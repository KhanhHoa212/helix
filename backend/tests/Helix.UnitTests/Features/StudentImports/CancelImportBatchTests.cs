using Helix.Application.Common.Exceptions;
using Helix.Application.Features.StudentImports.Commands.CancelImportBatch;
using Helix.Domain.Enums;
using Moq;

namespace Helix.UnitTests.Features.StudentImports;

public class CancelImportBatchTests
{
    [Fact]
    public async Task Handle_AuthorizedOwner_CancelsBatchAndReleasesEmailReservation()
    {
        var fixture = new StudentImportTestFixture(UserRole.HopeSchoolRepresentative);
        var batch = fixture.AddBatch(ownerId: fixture.Actor.Id);
        var original = Assert.Single(batch.Rows);

        await Handler(fixture).Handle(new(batch.Id, batch.UpdatedAt), CancellationToken.None);

        Assert.Equal(ImportBatchStatus.Cancelled, batch.Status);
        Assert.Null(batch.ReviewedById);
        Assert.Null(batch.ReviewedAt);
        Assert.Null(batch.RejectionReason);
        Assert.Null(original.PendingEmail);
        Assert.Null(original.CreatedUserId);
        Assert.Equal("student10@example.com", original.Email);
        Assert.Equal("Nguyễn Văn An", original.FullName);
        Assert.Equal(2, original.SourceRowNumber);
        Assert.Single(fixture.Users);
        Assert.Single(fixture.Batches);
    }

    [Fact]
    public async Task Handle_CancelPendingBatch_RemovesUnusedCreatedAccountsAndAuditsCount()
    {
        var fixture = new StudentImportTestFixture(UserRole.HopeSchoolRepresentative);
        var batch = fixture.AddBatch(ownerId: fixture.Actor.Id);
        var row = Assert.Single(batch.Rows);
        var user = new Helix.Domain.Entities.User { Id = 70, FullName = row.FullName, Email = row.Email, Role = UserRole.Student, Status = UserStatus.Pending };
        fixture.Users.Add(user);
        row.CreatedUserId = user.Id;
        row.CreatedUser = user;

        await Handler(fixture).Handle(new(batch.Id, batch.UpdatedAt), CancellationToken.None);

        Assert.DoesNotContain(user, fixture.Users);
        Assert.Null(row.CreatedUserId);
        Assert.Null(row.CreatedUser);
        Assert.Equal(ImportRowReviewStatus.Skipped, row.ReviewStatus);
        Assert.Equal("student10@example.com", row.Email);
        var details = fixture.AuditScope.Current!.Details!;
        Assert.Contains("1 pending accounts removed", details);
        Assert.DoesNotContain("@", details);
        fixture.Context.Verify(c => c.LockUsersAsync(It.Is<long[]>(ids => ids.SequenceEqual(new[] { 70L })), It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task Handle_CancelPendingBatch_KeepsAccountReferencedByAnotherPendingRow()
    {
        var fixture = new StudentImportTestFixture(UserRole.HopeSchoolRepresentative);
        var batch = fixture.AddBatch(ownerId: fixture.Actor.Id);
        var row = Assert.Single(batch.Rows);
        var user = new Helix.Domain.Entities.User { Id = 71, FullName = row.FullName, Email = row.Email, Role = UserRole.Student, Status = UserStatus.Pending };
        fixture.Users.Add(user);
        row.CreatedUserId = user.Id;
        row.CreatedUser = user;
        var other = fixture.AddBatch(id: 11, ownerId: 999);
        var otherRow = Assert.Single(other.Rows);
        otherRow.MatchedUserId = user.Id;
        otherRow.MatchedUser = user;

        await Handler(fixture).Handle(new(batch.Id, batch.UpdatedAt), CancellationToken.None);

        Assert.Contains(user, fixture.Users);
        Assert.Equal(user.Id, row.CreatedUserId);
        Assert.DoesNotContain("pending accounts removed", fixture.AuditScope.Current!.Details);
    }

    [Fact]
    public async Task Handle_CancelPendingBatch_KeepsAccountWithSelfStudyHistory()
    {
        var fixture = new StudentImportTestFixture(UserRole.HopeSchoolRepresentative);
        var batch = fixture.AddBatch(ownerId: fixture.Actor.Id);
        var row = Assert.Single(batch.Rows);
        var user = new Helix.Domain.Entities.User { Id = 72, FullName = row.FullName, Email = row.Email, Role = UserRole.Student, Status = UserStatus.Pending };
        fixture.Users.Add(user);
        row.CreatedUserId = user.Id;
        row.CreatedUser = user;
        fixture.Context.Setup(c => c.HasSelfStudySchemaAsync(It.IsAny<CancellationToken>())).ReturnsAsync(true);
        fixture.Context.SetupGet(c => c.SelfStudySessions).Returns(Helix.UnitTests.TestSupport.MockDbSetFactory.Create(
            new List<Helix.Domain.Entities.SelfStudySession> { new() { Id = 1, StudentId = user.Id } }).Object);

        await Handler(fixture).Handle(new(batch.Id, batch.UpdatedAt), CancellationToken.None);

        Assert.Contains(user, fixture.Users);
    }

    [Fact]
    public async Task Handle_CancelPendingBatch_LeavesMatchedExistingAccountUntouched()
    {
        var fixture = new StudentImportTestFixture(UserRole.HopeSchoolRepresentative);
        var batch = fixture.AddBatch(ownerId: fixture.Actor.Id);
        var row = Assert.Single(batch.Rows);
        var existing = new Helix.Domain.Entities.User { Id = 72, FullName = row.FullName, Email = row.Email, Role = UserRole.Student, Status = UserStatus.Pending };
        fixture.Users.Add(existing);
        row.MatchedUserId = existing.Id;
        row.MatchedUser = existing;

        await Handler(fixture).Handle(new(batch.Id, batch.UpdatedAt), CancellationToken.None);

        Assert.Contains(existing, fixture.Users);
        Assert.Equal(existing.Id, row.MatchedUserId);
    }

    [Theory]
    [InlineData(UserRole.Coordinator)]
    [InlineData(UserRole.Admin)]
    [InlineData(UserRole.Mentor)]
    [InlineData(UserRole.Student)]
    public async Task Handle_NonRepresentative_RejectsWithForbidden(UserRole role)
    {
        var fixture = new StudentImportTestFixture(role);
        var batch = fixture.AddBatch(ownerId: fixture.Actor.Id);

        await Assert.ThrowsAsync<ForbiddenAccessException>(() => Handler(fixture).Handle(
            new(batch.Id, batch.UpdatedAt), CancellationToken.None));

        Assert.Equal(ImportBatchStatus.Pending, batch.Status);
        fixture.VerifyNoSave();
    }

    [Fact]
    public async Task Handle_Representative_CanCancelBatchSubmittedByAnotherRepresentative()
    {
        // Shared Hope School dataset: any representative may withdraw any pending batch.
        var fixture = new StudentImportTestFixture(UserRole.HopeSchoolRepresentative);
        var batch = fixture.AddBatch(ownerId: 999); // Submitted by another representative

        await Handler(fixture).Handle(new(batch.Id, batch.UpdatedAt), CancellationToken.None);

        Assert.Equal(ImportBatchStatus.Cancelled, batch.Status);
        Assert.Null(batch.Rows.Single().PendingEmail);
    }

    [Theory]
    [InlineData(ImportBatchStatus.Approved)]
    [InlineData(ImportBatchStatus.Rejected)]
    [InlineData(ImportBatchStatus.Cancelled)]
    public async Task Handle_AlreadyProcessed_Conflicts(ImportBatchStatus status)
    {
        var fixture = new StudentImportTestFixture(UserRole.HopeSchoolRepresentative);
        var batch = fixture.AddBatch(ownerId: fixture.Actor.Id, status: status);

        await Assert.ThrowsAsync<ConflictException>(() => Handler(fixture).Handle(
            new(batch.Id, batch.UpdatedAt), CancellationToken.None));

        Assert.Equal(status, batch.Status);
        fixture.VerifyNoSave();
    }

    [Fact]
    public async Task Handle_StaleExpectedVersion_ConflictsAndKeepsReservation()
    {
        var fixture = new StudentImportTestFixture(UserRole.HopeSchoolRepresentative);
        var batch = fixture.AddBatch(ownerId: fixture.Actor.Id);

        await Assert.ThrowsAsync<ConflictException>(() => Handler(fixture).Handle(
            new(batch.Id, batch.UpdatedAt.AddMinutes(-1)), CancellationToken.None));

        Assert.Equal(ImportBatchStatus.Pending, batch.Status);
        Assert.NotNull(batch.Rows.Single().PendingEmail);
        fixture.VerifyNoSave();
    }

    [Fact]
    public async Task Handle_BatchDoesNotExist_ReturnsNotFound()
    {
        var fixture = new StudentImportTestFixture(UserRole.HopeSchoolRepresentative);

        await Assert.ThrowsAsync<NotFoundException>(() => Handler(fixture).Handle(
            new(999, StudentImportTestFixture.Now), CancellationToken.None));

        fixture.VerifyNoSave();
    }

    [Fact]
    public async Task Handle_CancelPendingBatch_NotifiesActiveCoordinatorsAfterSave()
    {
        // Arrange
        var fixture = new StudentImportTestFixture(UserRole.HopeSchoolRepresentative);
        var batch = fixture.AddBatch(ownerId: fixture.Actor.Id);
        fixture.Users.Add(new Helix.Domain.Entities.User { Id = 50, FullName = "Coordinator A", Email = "a@helix.test", Role = UserRole.Coordinator, Status = UserStatus.Active });
        fixture.Users.Add(new Helix.Domain.Entities.User { Id = 52, FullName = "Coordinator C", Email = "c@helix.test", Role = UserRole.Coordinator, Status = UserStatus.Inactive });
        IEnumerable<long> recipients = [];
        fixture.Publisher.Setup(p => p.EnqueueMany(It.IsAny<IEnumerable<long>>(), It.IsAny<NotificationType>(),
                It.IsAny<string>(), It.IsAny<string?>(), It.IsAny<string?>()))
            .Callback<IEnumerable<long>, NotificationType, string, string?, string?>((ids, _, _, _, _) => recipients = ids.ToList());

        // Act
        await Handler(fixture).Handle(new(batch.Id, batch.UpdatedAt), CancellationToken.None);

        // Assert
        Assert.Equal([50L], recipients);
        fixture.Publisher.Verify(p => p.EnqueueMany(
            It.IsAny<IEnumerable<long>>(),
            NotificationType.Enrollment,
            "Danh sách học viên đã bị huỷ",
            It.Is<string?>(content => content != null && content.Contains($"#{batch.Id}")),
            "/coordinator/import-reviews"), Times.Once);
        fixture.Publisher.Verify(p => p.DispatchQueuedRealtimeAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task Handle_StaleBatch_DoesNotNotifyCoordinators()
    {
        // Arrange
        var fixture = new StudentImportTestFixture(UserRole.HopeSchoolRepresentative);
        var batch = fixture.AddBatch(ownerId: fixture.Actor.Id);

        // Act
        await Assert.ThrowsAsync<ConflictException>(() => Handler(fixture).Handle(
            new(batch.Id, batch.UpdatedAt.AddMinutes(-1)), CancellationToken.None));

        // Assert
        fixture.Publisher.Verify(p => p.EnqueueMany(It.IsAny<IEnumerable<long>>(), It.IsAny<NotificationType>(),
            It.IsAny<string>(), It.IsAny<string?>(), It.IsAny<string?>()), Times.Never);
    }

    private static CancelImportBatchCommandHandler Handler(StudentImportTestFixture fixture)
        => new(fixture.Context.Object, fixture.CurrentUser.Object, fixture.AuditScope, fixture.Publisher.Object);
}
