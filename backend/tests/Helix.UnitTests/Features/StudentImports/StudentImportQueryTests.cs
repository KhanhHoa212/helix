using Helix.Application.Common.Exceptions;
using Helix.Application.Features.StudentImports.Queries.GetImportBatchDetail;
using Helix.Application.Features.StudentImports.Queries.GetImportBatches;
using Helix.Domain.Entities;
using Helix.Domain.Enums;

namespace Helix.UnitTests.Features.StudentImports;

public class StudentImportQueryTests
{
    [Fact]
    public async Task List_Representative_ReturnsBatchesFromAllRepresentatives()
    {
        // Hope School is one organization: every representative account shares the
        // same batch history, regardless of who submitted each batch.
        var fixture = new StudentImportTestFixture();
        fixture.AddBatch(10);
        fixture.AddBatch(11, status: ImportBatchStatus.Approved);
        fixture.AddBatch(12, ownerId: 42);

        var result = await ListHandler(fixture).Handle(new(), CancellationToken.None);

        Assert.Equal(3, result.TotalCount);
        Assert.Equal([12L, 11L, 10L], result.Items.Select(batch => batch.Id));
        Assert.Contains(result.Items, batch => batch.SubmittedById == 42);
        fixture.VerifyNoSave();
    }

    [Theory]
    [InlineData(UserRole.Coordinator)]
    [InlineData(UserRole.Admin)]
    public async Task List_Reviewer_CanSeeBatchesFromDifferentRepresentatives(UserRole role)
    {
        var fixture = new StudentImportTestFixture(role);
        fixture.AddBatch(10, ownerId: 42);
        fixture.AddBatch(11, ownerId: 43);

        var result = await ListHandler(fixture).Handle(new(), CancellationToken.None);

        Assert.Equal(2, result.TotalCount);
        Assert.Equal([43L, 42L], result.Items.Select(batch => batch.SubmittedById));
    }

    [Fact]
    public async Task List_StatusAndCaseInsensitiveSearch_AppliesFiltersBeforePaging()
    {
        var fixture = new StudentImportTestFixture();
        fixture.AddBatch(10).FileName = "Autumn-students.xlsx";
        fixture.AddBatch(11).FileName = "autumn-second.xlsx";
        fixture.AddBatch(12, status: ImportBatchStatus.Rejected).FileName = "autumn-rejected.xlsx";
        fixture.AddBatch(13).FileName = "spring.xlsx";
        fixture.AddBatch(14, ownerId: 42).FileName = "autumn-private.xlsx";

        var result = await ListHandler(fixture).Handle(
            new(Status: ImportBatchStatus.Pending, SearchTerm: " AUTUMN ", PageNumber: 2, PageSize: 1), CancellationToken.None);

        // Matches batches 10, 11 and the other representative's 14; ordered by Id desc
        // (equal timestamps), so page 2 of size 1 is batch 11.
        Assert.Equal(3, result.TotalCount);
        Assert.Equal(11, Assert.Single(result.Items).Id);
        Assert.Equal(2, result.PageNumber);
        Assert.Equal(1, result.PageSize);
    }

    [Fact]
    public async Task List_EqualCreationTimestamps_UsesIdToKeepAdjacentPagesStable()
    {
        var fixture = new StudentImportTestFixture();
        fixture.AddBatch(10);
        fixture.AddBatch(30);
        fixture.AddBatch(20);

        var first = await ListHandler(fixture).Handle(new(PageNumber: 1, PageSize: 2), CancellationToken.None);
        var second = await ListHandler(fixture).Handle(new(PageNumber: 2, PageSize: 2), CancellationToken.None);

        Assert.Equal([30L, 20L], first.Items.Select(batch => batch.Id));
        Assert.Equal(10, Assert.Single(second.Items).Id);
    }

    [Fact]
    public async Task List_LargePageNumber_ReturnsEmptyPageWithCorrectTotal()
    {
        var fixture = new StudentImportTestFixture();
        fixture.AddBatch();

        var result = await ListHandler(fixture).Handle(new(PageNumber: int.MaxValue, PageSize: 100), CancellationToken.None);

        Assert.Empty(result.Items);
        Assert.Equal(1, result.TotalCount);
    }

    [Fact]
    public async Task Detail_OwnRejectedBatch_ReturnsReasonRowsAndSourceOrder()
    {
        var fixture = new StudentImportTestFixture();
        var batch = fixture.AddBatch(status: ImportBatchStatus.Rejected);
        batch.RejectionReason = "Please correct student details.";
        batch.ReviewedById = 90;
        batch.ReviewedBy = new User { Id = 90, FullName = "Coordinator" };
        batch.ReviewedAt = StudentImportTestFixture.Now;
        batch.Rows.Single().SourceRowNumber = 8;
        batch.Rows.Add(new ImportBatchRow
        {
            Id = 101, SourceRowNumber = 3, FullName = "Earlier Student", Email = "earlier@example.com", CreatedUserId = null
        });
        batch.TotalRecords = 2;

        var result = await DetailHandler(fixture).Handle(new(batch.Id), CancellationToken.None);

        Assert.Equal(batch.RejectionReason, result.RejectionReason);
        Assert.Equal("Coordinator", result.ReviewedByName);
        Assert.Equal([3, 8], result.Rows.Select(row => row.SourceRowNumber));
        Assert.Equal("student10@example.com", result.Rows[1].Email);
        Assert.Equal(batch.UpdatedAt, result.UpdatedAt);
    }

    [Fact]
    public async Task Detail_PendingBatchWithClass_ReturnsClassContextAndSeatsNeeded()
    {
        var fixture = new StudentImportTestFixture(UserRole.Coordinator);
        var targetClass = fixture.Classes.Single();
        targetClass.Status = ClassStatus.InProgress;
        targetClass.StartDate = new DateOnly(2026, 9, 1);
        targetClass.EndDate = new DateOnly(2026, 12, 20);
        targetClass.Mentor = new User { Id = 61, FullName = "Mentor Minh" };
        targetClass.Enrollments =
        [
            new Enrollment { Id = 1, StudentId = 500, ClassId = targetClass.Id, Status = EnrollmentStatus.Active },
            new Enrollment { Id = 2, StudentId = 501, ClassId = targetClass.Id, Status = EnrollmentStatus.Dropped },
        ];
        var batch = fixture.AddBatch(classId: targetClass.Id);
        batch.Class = targetClass;
        // Row 100 already has an Active enrollment in the class: it is skipped on approval and takes no seat.
        batch.Rows.Single().MatchedUserId = 500;
        batch.Rows.Add(new ImportBatchRow { Id = 101, SourceRowNumber = 3, FullName = "New Student", Email = "new@example.com" });
        // A student whose earlier enrollment was dropped needs a seat again.
        batch.Rows.Add(new ImportBatchRow { Id = 102, SourceRowNumber = 4, FullName = "Returning", Email = "back@example.com", MatchedUserId = 501 });
        // Rows that were already decided never need a seat.
        batch.Rows.Add(new ImportBatchRow
        {
            Id = 103, SourceRowNumber = 5, FullName = "Decided", Email = "done@example.com", ReviewStatus = ImportRowReviewStatus.Rejected
        });
        batch.TotalRecords = 4;

        var result = await DetailHandler(fixture).Handle(new(batch.Id), CancellationToken.None);

        Assert.Equal(targetClass.Id, result.ClassId);
        Assert.Equal("ENG101-01", result.ClassName);
        Assert.Equal("English 101", result.CourseName);
        Assert.Equal("English Program", result.ProgramName);
        Assert.Equal(ClassStatus.InProgress, result.ClassStatus);
        Assert.Equal(new DateOnly(2026, 9, 1), result.ClassStartDate);
        Assert.Equal(new DateOnly(2026, 12, 20), result.ClassEndDate);
        Assert.Equal("Mentor Minh", result.MentorName);
        Assert.Equal(30, result.ClassCapacity);
        Assert.Equal(1, result.ClassActiveCount);
        Assert.Equal(2, result.SeatsNeeded);
    }

    [Fact]
    public async Task Detail_NonPendingBatchWithClass_ReturnsNoSeatsNeeded()
    {
        var fixture = new StudentImportTestFixture(UserRole.Coordinator);
        var targetClass = fixture.Classes.Single();
        var batch = fixture.AddBatch(status: ImportBatchStatus.Rejected, classId: targetClass.Id);
        batch.Class = targetClass;

        var result = await DetailHandler(fixture).Handle(new(batch.Id), CancellationToken.None);

        Assert.Equal("English 101", result.CourseName);
        Assert.Null(result.MentorName);
        Assert.Null(result.SeatsNeeded);
    }

    [Fact]
    public async Task Detail_BatchWithoutClass_LeavesClassContextEmpty()
    {
        var fixture = new StudentImportTestFixture();
        var batch = fixture.AddBatch();

        var result = await DetailHandler(fixture).Handle(new(batch.Id), CancellationToken.None);

        Assert.Null(result.ClassName);
        Assert.Null(result.CourseName);
        Assert.Null(result.ProgramName);
        Assert.Null(result.ClassStatus);
        Assert.Null(result.SeatsNeeded);
    }

    [Fact]
    public async Task Detail_Representative_CanReadBatchSubmittedByAnotherRepresentative()
    {
        // Shared Hope School dataset: representatives can open any Hope School batch.
        var fixture = new StudentImportTestFixture();
        var batch = fixture.AddBatch(ownerId: 42);

        var result = await DetailHandler(fixture).Handle(new(batch.Id), CancellationToken.None);

        Assert.Equal(batch.Id, result.Id);
        Assert.Equal(42, result.SubmittedById);
        Assert.Single(result.Rows);
        fixture.VerifyNoSave();
    }

    [Theory]
    [InlineData(UserRole.Coordinator)]
    [InlineData(UserRole.Admin)]
    public async Task Detail_Reviewer_CanReadOtherRepresentativesBatch(UserRole role)
    {
        var fixture = new StudentImportTestFixture(role);
        var batch = fixture.AddBatch(ownerId: 42);

        var result = await DetailHandler(fixture).Handle(new(batch.Id), CancellationToken.None);

        Assert.Equal(batch.Id, result.Id);
        Assert.Equal(42, result.SubmittedById);
        Assert.Single(result.Rows);
    }

    [Theory]
    [InlineData(UserRole.Mentor)]
    [InlineData(UserRole.Student)]
    public async Task Read_UnsupportedRole_IsForbiddenForListAndDetail(UserRole role)
    {
        var fixture = new StudentImportTestFixture(role);
        var batch = fixture.AddBatch();

        await Assert.ThrowsAsync<ForbiddenAccessException>(() => ListHandler(fixture).Handle(new(), CancellationToken.None));
        await Assert.ThrowsAsync<ForbiddenAccessException>(() => DetailHandler(fixture).Handle(new(batch.Id), CancellationToken.None));
    }

    [Theory]
    [InlineData(UserStatus.Inactive)]
    [InlineData(UserStatus.Pending)]
    public async Task Read_InactiveActor_IsForbiddenForListAndDetail(UserStatus status)
    {
        var fixture = new StudentImportTestFixture();
        fixture.Actor.Status = status;
        var batch = fixture.AddBatch();

        await Assert.ThrowsAsync<ForbiddenAccessException>(() => ListHandler(fixture).Handle(new(), CancellationToken.None));
        await Assert.ThrowsAsync<ForbiddenAccessException>(() => DetailHandler(fixture).Handle(new(batch.Id), CancellationToken.None));
    }

    [Theory]
    [InlineData(0, 20, false)]
    [InlineData(1, 0, false)]
    [InlineData(1, 101, false)]
    [InlineData(1, 1, true)]
    [InlineData(1, 100, true)]
    public void ListValidation_PaginationBounds_MatchSharedContract(int page, int size, bool expected)
    {
        Assert.Equal(expected, new GetImportBatchesQueryValidator().Validate(new GetImportBatchesQuery(PageNumber: page, PageSize: size)).IsValid);
    }

    [Fact]
    public void ListValidation_UnknownStatus_IsInvalid()
    {
        Assert.False(new GetImportBatchesQueryValidator().Validate(new GetImportBatchesQuery(Status: (ImportBatchStatus)99)).IsValid);
    }

    private static GetImportBatchesQueryHandler ListHandler(StudentImportTestFixture fixture) =>
        new(fixture.Context.Object, fixture.CurrentUser.Object);

    private static GetImportBatchDetailQueryHandler DetailHandler(StudentImportTestFixture fixture) =>
        new(fixture.Context.Object, fixture.CurrentUser.Object);
}
