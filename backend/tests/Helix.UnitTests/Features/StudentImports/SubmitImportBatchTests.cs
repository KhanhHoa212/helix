using Helix.Application.Common.Exceptions;
using Helix.Application.Features.StudentImports.Commands.SubmitImportBatch;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Microsoft.EntityFrameworkCore;
using Moq;

namespace Helix.UnitTests.Features.StudentImports;

public class SubmitImportBatchTests
{
    [Fact]
    public async Task Handle_ValidStudents_CreatesOwnedPendingSnapshotWithoutAccounts()
    {
        var fixture = new StudentImportTestFixture();
        var command = StudentImportTestFixture.ValidSubmit() with
        {
            Rows = [new(4, "  Nguyễn Văn An  ", "  AN@EXAMPLE.COM  ", " 0901234567 "),
                new(8, "Trần Thị Bình", "binh@example.com", " ")]
        };

        var result = await Handler(fixture).Handle(command, CancellationToken.None);

        var batch = Assert.Single(fixture.Batches);
        Assert.Equal(fixture.Actor.Id, batch.SubmittedById);
        Assert.Equal(ImportBatchStatus.Pending, batch.Status);
        Assert.Equal(2, batch.TotalRecords);
        Assert.Equal(command.ClientRequestId, batch.ClientRequestId);
        Assert.Null(batch.ReviewedById);
        Assert.Null(batch.ReviewedAt);
        Assert.Null(batch.RejectionReason);
        var rows = batch.Rows.OrderBy(row => row.SourceRowNumber).ToArray();
        Assert.Equal([4, 8], rows.Select(row => row.SourceRowNumber));
        Assert.Equal("Nguyễn Văn An", rows[0].FullName);
        Assert.Equal("an@example.com", rows[0].Email);
        Assert.Equal("0901234567", rows[0].Phone);
        Assert.Null(rows[1].Phone);
        Assert.All(rows, row =>
        {
            Assert.Equal(row.Email, row.PendingEmail);
            Assert.Null(row.CreatedUserId);
        });
        Assert.Equal(ImportBatchStatus.Pending, result.Status);
        Assert.Single(fixture.Users);
        fixture.Context.Verify(context => context.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.AtLeastOnce);
    }

    [Theory]
    [InlineData(UserRole.Admin)]
    [InlineData(UserRole.Coordinator)]
    [InlineData(UserRole.Mentor)]
    [InlineData(UserRole.Student)]
    public async Task Handle_ActorIsNotRepresentative_RejectsWithoutWriting(UserRole role)
    {
        var fixture = new StudentImportTestFixture(role);

        await Assert.ThrowsAsync<ForbiddenAccessException>(() => Handler(fixture).Handle(
            StudentImportTestFixture.ValidSubmit(), CancellationToken.None));

        Assert.Empty(fixture.Batches);
        fixture.VerifyNoSave();
    }

    [Theory]
    [InlineData(UserStatus.Inactive)]
    [InlineData(UserStatus.Pending)]
    public async Task Handle_RepresentativeIsNotActive_RejectsWithoutWriting(UserStatus status)
    {
        var fixture = new StudentImportTestFixture();
        fixture.Actor.Status = status;

        await Assert.ThrowsAsync<ForbiddenAccessException>(() => Handler(fixture).Handle(
            StudentImportTestFixture.ValidSubmit(), CancellationToken.None));

        fixture.VerifyNoSave();
    }

    [Fact]
    public async Task Handle_Unauthenticated_RejectsWithoutWriting()
    {
        var fixture = new StudentImportTestFixture();
        fixture.CurrentUser.SetupGet(current => current.IsAuthenticated).Returns(false);

        await Assert.ThrowsAsync<UnauthorizedAccessException>(() => Handler(fixture).Handle(
            StudentImportTestFixture.ValidSubmit(), CancellationToken.None));

        fixture.VerifyNoSave();
    }

    [Fact]
    public async Task Handle_MissingCurrentUser_RejectsWithoutWriting()
    {
        var fixture = new StudentImportTestFixture();
        fixture.CurrentUser.SetupGet(current => current.UserId).Returns("9999");

        await Assert.ThrowsAsync<UnauthorizedAccessException>(() => Handler(fixture).Handle(
            StudentImportTestFixture.ValidSubmit(), CancellationToken.None));

        Assert.Empty(fixture.Batches);
        fixture.VerifyNoSave();
    }

    [Theory]
    [InlineData(UserStatus.Active)]
    [InlineData(UserStatus.Inactive)]
    [InlineData(UserStatus.Pending)]
    public async Task Handle_EmailAlreadyBelongsToAnyAccount_RejectsWholeBatch(UserStatus status)
    {
        var fixture = new StudentImportTestFixture();
        fixture.Users.Add(new User { Id = 90, Email = "AN@example.com", Role = UserRole.Mentor, Status = status });
        var command = StudentImportTestFixture.ValidSubmit() with
        {
            Rows = [new(2, "Available Student", "available@example.com", null), new(3, "An", " an@example.com ", null)]
        };

        await Assert.ThrowsAsync<ConflictException>(() => Handler(fixture).Handle(command, CancellationToken.None));

        Assert.Empty(fixture.Batches);
        fixture.VerifyNoSave();
    }

    [Fact]
    public async Task Handle_EmailReservedByAnotherRepresentative_RejectsWithoutDisclosingTheirBatch()
    {
        var fixture = new StudentImportTestFixture();
        var pending = fixture.AddBatch(ownerId: 42);
        var command = StudentImportTestFixture.ValidSubmit() with
        {
            Rows = [new(2, "Student", pending.Rows.Single().Email, null)]
        };

        var error = await Assert.ThrowsAsync<ConflictException>(() => Handler(fixture).Handle(command, CancellationToken.None));

        Assert.DoesNotContain("Other Representative", error.Message);
        Assert.Single(fixture.Batches);
        fixture.VerifyNoSave();
    }

    [Fact]
    public async Task Handle_EmailFromRejectedBatch_AllowsNewSubmission()
    {
        var fixture = new StudentImportTestFixture();
        var rejected = fixture.AddBatch(status: ImportBatchStatus.Rejected);
        var command = StudentImportTestFixture.ValidSubmit() with
        {
            Rows = [new(2, "Student", rejected.Rows.Single().Email, null)]
        };

        await Handler(fixture).Handle(command, CancellationToken.None);

        Assert.Equal(2, fixture.Batches.Count);
        Assert.Equal(ImportBatchStatus.Rejected, rejected.Status);
        Assert.Single(fixture.Batches, batch => batch.Status == ImportBatchStatus.Pending);
    }

    [Fact]
    public async Task Handle_RepeatedRequestWithSamePayload_ReturnsOriginalBatchWithoutWritingAgain()
    {
        var fixture = new StudentImportTestFixture();
        var command = StudentImportTestFixture.ValidSubmit();
        var handler = Handler(fixture);
        var first = await handler.Handle(command, CancellationToken.None);
        fixture.Context.Invocations.Clear();

        var replay = await handler.Handle(command, CancellationToken.None);

        Assert.Equal(first.Id, replay.Id);
        Assert.Single(fixture.Batches);
        fixture.VerifyNoSave();
    }

    [Fact]
    public async Task Handle_ReusedRequestIdWithChangedStudents_RejectsAndPreservesOriginalSnapshot()
    {
        var fixture = new StudentImportTestFixture();
        var original = StudentImportTestFixture.ValidSubmit();
        var handler = Handler(fixture);
        await handler.Handle(original, CancellationToken.None);
        fixture.Context.Invocations.Clear();
        var altered = original with { Rows = [new(2, "Changed Name", "changed@example.com", null)] };

        await Assert.ThrowsAsync<ConflictException>(() => handler.Handle(altered, CancellationToken.None));

        Assert.Equal("an@example.com", Assert.Single(Assert.Single(fixture.Batches).Rows).Email);
        fixture.VerifyNoSave();
    }

    [Fact]
    public async Task Handle_SubmitSuccess_EnrichesAuditBeforeCommit()
    {
        var fixture = new StudentImportTestFixture();
        string? detailsAtSave = null;
        fixture.Context.Setup(context => context.SaveChangesAsync(It.IsAny<CancellationToken>()))
            .Callback(() => detailsAtSave = fixture.AuditScope.Current!.Details)
            .ReturnsAsync(1);

        await Handler(fixture).Handle(StudentImportTestFixture.ValidSubmit(), CancellationToken.None);

        Assert.False(string.IsNullOrWhiteSpace(detailsAtSave));
    }

    [Fact]
    public async Task Handle_DatabaseWriteFails_DoesNotReportSuccessfulSubmission()
    {
        var fixture = new StudentImportTestFixture();
        fixture.Context.Setup(context => context.SaveChangesAsync(It.IsAny<CancellationToken>()))
            .ThrowsAsync(new DbUpdateException("write failed"));

        await Assert.ThrowsAsync<DbUpdateException>(() => Handler(fixture).Handle(
            StudentImportTestFixture.ValidSubmit(), CancellationToken.None));
    }

    [Fact]
    public async Task Handle_EquivalentNormalizedPayload_ReturnsOriginalBatchWithoutSaving()
    {
        // Arrange
        var fixture = new StudentImportTestFixture();
        var command = StudentImportTestFixture.ValidSubmit() with
        {
            FileName = "  students.xlsx  ",
            Rows = [new(8, "  Binh  ", " BINH@EXAMPLE.COM ", " "),
                new(2, "  An  ", " AN@EXAMPLE.COM ", " 0901234567 ")]
        };
        var handler = Handler(fixture);
        var first = await handler.Handle(command, CancellationToken.None);
        fixture.Context.Invocations.Clear();

        // Act
        var replay = await handler.Handle(command with
        {
            FileName = "students.xlsx",
            Rows = [new(2, "An", "an@example.com", "0901234567"),
                new(8, "Binh", "binh@example.com", null)]
        }, CancellationToken.None);

        // Assert
        Assert.Equal(first.Id, replay.Id);
        var batch = Assert.Single(fixture.Batches);
        Assert.Equal("students.xlsx", batch.FileName);
        Assert.Equal(new[] { 2, 8 }, batch.Rows.Select(row => row.SourceRowNumber));
        fixture.VerifyNoSave();
    }

    private static SubmitImportBatchCommandHandler Handler(StudentImportTestFixture fixture) => new(
        fixture.Context.Object, fixture.CurrentUser.Object, fixture.AuditScope);
}
