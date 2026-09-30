using Helix.Application.Common.Exceptions;
using Helix.Application.Features.StudentImports.Commands.RejectImportBatch;
using Helix.Domain.Enums;
using Microsoft.EntityFrameworkCore;
using Moq;

namespace Helix.UnitTests.Features.StudentImports;

public class RejectImportBatchTests
{
    [Theory]
    [InlineData(UserRole.Coordinator)]
    [InlineData(UserRole.Admin)]
    public async Task Handle_AuthorizedReview_RecordsReasonAndReleasesReservationWithoutCreatingAccount(UserRole role)
    {
        var fixture = new StudentImportTestFixture(role);
        var batch = fixture.AddBatch(ownerId: 42);
        var original = Assert.Single(batch.Rows);

        await Handler(fixture).Handle(new(batch.Id, batch.UpdatedAt, "  Correct the student list.  "), CancellationToken.None);

        Assert.Equal(ImportBatchStatus.Rejected, batch.Status);
        Assert.Equal("Correct the student list.", batch.RejectionReason);
        Assert.Equal(fixture.Actor.Id, batch.ReviewedById);
        Assert.Equal(StudentImportTestFixture.Now, batch.ReviewedAt);
        Assert.Null(original.PendingEmail);
        Assert.Null(original.CreatedUserId);
        Assert.Equal("student10@example.com", original.Email);
        Assert.Equal("Nguyễn Văn An", original.FullName);
        Assert.Equal(2, original.SourceRowNumber);
        Assert.Single(fixture.Users);
        Assert.Single(fixture.Batches);
    }

    [Theory]
    [InlineData(UserRole.HopeSchoolRepresentative)]
    [InlineData(UserRole.Mentor)]
    [InlineData(UserRole.Student)]
    public async Task Handle_NonReviewer_RejectsWithoutWriting(UserRole role)
    {
        var fixture = new StudentImportTestFixture(role);
        var batch = fixture.AddBatch();

        await Assert.ThrowsAsync<ForbiddenAccessException>(() => Handler(fixture).Handle(
            new(batch.Id, batch.UpdatedAt, "Incorrect list"), CancellationToken.None));

        Assert.Equal(ImportBatchStatus.Pending, batch.Status);
        fixture.VerifyNoSave();
    }

    [Theory]
    [InlineData(ImportBatchStatus.Approved)]
    [InlineData(ImportBatchStatus.Rejected)]
    public async Task Handle_AlreadyReviewed_ConflictsAndKeepsOriginalDecision(ImportBatchStatus status)
    {
        var fixture = new StudentImportTestFixture(UserRole.Coordinator);
        var batch = fixture.AddBatch(ownerId: 42, status: status);
        batch.ReviewedById = 99;
        batch.ReviewedAt = StudentImportTestFixture.Now.AddHours(-1);
        batch.RejectionReason = status == ImportBatchStatus.Rejected ? "Original reason" : null;

        await Assert.ThrowsAsync<ConflictException>(() => Handler(fixture).Handle(
            new(batch.Id, batch.UpdatedAt, "Overwrite reason"), CancellationToken.None));

        Assert.Equal(status, batch.Status);
        Assert.Equal(99, batch.ReviewedById);
        Assert.Equal(status == ImportBatchStatus.Rejected ? "Original reason" : null, batch.RejectionReason);
        fixture.VerifyNoSave();
    }

    [Fact]
    public async Task Handle_StaleExpectedVersion_ConflictsAndKeepsReservation()
    {
        var fixture = new StudentImportTestFixture(UserRole.Coordinator);
        var batch = fixture.AddBatch(ownerId: 42);

        await Assert.ThrowsAsync<ConflictException>(() => Handler(fixture).Handle(
            new(batch.Id, batch.UpdatedAt.AddMinutes(-1), "Incorrect list"), CancellationToken.None));

        Assert.Equal(ImportBatchStatus.Pending, batch.Status);
        Assert.NotNull(batch.Rows.Single().PendingEmail);
        fixture.VerifyNoSave();
    }

    [Fact]
    public async Task Handle_BatchDoesNotExist_ReturnsNotFound()
    {
        var fixture = new StudentImportTestFixture(UserRole.Coordinator);

        await Assert.ThrowsAsync<NotFoundException>(() => Handler(fixture).Handle(
            new(999, StudentImportTestFixture.Now, "Incorrect list"), CancellationToken.None));

        fixture.VerifyNoSave();
    }

    [Fact]
    public async Task Handle_DatabaseDetectsConcurrentReview_ReportsConflict()
    {
        var fixture = new StudentImportTestFixture(UserRole.Coordinator);
        var batch = fixture.AddBatch(ownerId: 42);
        fixture.Context.Setup(context => context.SaveChangesAsync(It.IsAny<CancellationToken>()))
            .ThrowsAsync(new DbUpdateConcurrencyException("Another reviewer won."));

        await Assert.ThrowsAnyAsync<ConflictException>(() => Handler(fixture).Handle(
            new(batch.Id, batch.UpdatedAt, "Incorrect list"), CancellationToken.None));
    }

    [Fact]
    public async Task Handle_RejectSuccess_EnrichesAuditBeforeCommit()
    {
        var fixture = new StudentImportTestFixture(UserRole.Coordinator);
        var batch = fixture.AddBatch(ownerId: 42);
        fixture.Context.Setup(context => context.SaveChangesAsync(It.IsAny<CancellationToken>()))
            .Callback(() =>
            {
                Assert.Equal(batch.Id.ToString(), fixture.AuditScope.Current!.EntityId);
                Assert.Contains("Incorrect list", fixture.AuditScope.Current.Details);
            }).ReturnsAsync(1);

        await Handler(fixture).Handle(new(batch.Id, batch.UpdatedAt, "Incorrect list"), CancellationToken.None);
    }

    private static RejectImportBatchCommandHandler Handler(StudentImportTestFixture fixture) => new(
        fixture.Context.Object, fixture.CurrentUser.Object, fixture.Clock.Object, fixture.AuditScope);
}
