using Helix.UnitTests.TestSupport;
using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.StudentImports.Commands.ApproveImportBatch;
using Helix.Application.Features.StudentImports.Commands.RejectImportBatch;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Microsoft.EntityFrameworkCore;
using Moq;

namespace Helix.UnitTests.Features.StudentImports;

public class ApproveImportBatchTests
{
    [Theory]
    [InlineData(UserRole.Coordinator)]
    [InlineData(UserRole.Admin)]
    public async Task Handle_ReviewerApproves_CreatesPendingStudentWithActivationAndPreservesProvenance(UserRole role)
    {
        var fixture = new StudentImportTestFixture(role);
        var batch = fixture.AddBatch(ownerId: 42);
        var row = Assert.Single(batch.Rows);

        await Handler(fixture).Handle(new(batch.Id, batch.UpdatedAt), CancellationToken.None);

        var student = Assert.Single(fixture.Users, user => user.Id != fixture.Actor.Id);
        Assert.Equal(row.FullName, student.FullName);
        Assert.Equal(row.Email, student.Email);
        Assert.Equal(row.Phone, student.Phone);
        Assert.Equal(UserRole.Student, student.Role);
        Assert.Equal(UserStatus.Pending, student.Status);
        Assert.Null(student.PasswordHash);
        Assert.Null(student.GoogleId);
        Assert.False(string.IsNullOrWhiteSpace(student.ActivationToken));
        Assert.Equal(StudentImportTestFixture.Now.AddHours(72), student.ActivationTokenExpiresAt);
        Assert.Empty(student.Enrollments);
        Assert.Equal(ImportBatchStatus.Approved, batch.Status);
        Assert.Equal(fixture.Actor.Id, batch.ReviewedById);
        Assert.Equal(StudentImportTestFixture.Now, batch.ReviewedAt);
        Assert.Null(batch.RejectionReason);
        Assert.Null(row.PendingEmail);
        Assert.Same(student, row.CreatedUser);
        Assert.Equal(2, row.SourceRowNumber);
        var outboxJob = Assert.Single(fixture.OutboxJobs);
        Assert.Equal(student.Email, outboxJob.ToEmail);
        OneTimeTokenAssert.EmailCarriesRawTokenFor(student.ActivationToken, outboxJob.Body);
        fixture.OutboxProcessor.Verify(processor => processor.Trigger(), Times.Once);
        fixture.Context.VerifyGet(context => context.Enrollments, Times.Never);
    }

    [Fact]
    public async Task Handle_SeveralStudents_CreatesEveryAccountWithDistinctActivationTokens()
    {
        var fixture = new StudentImportTestFixture(UserRole.Coordinator);
        var batch = fixture.AddBatch(ownerId: 42);
        batch.TotalRecords = 2;
        batch.Rows.Add(new ImportBatchRow
        {
            Id = 101, ImportBatchId = batch.Id, ImportBatch = batch, SourceRowNumber = 5,
            FullName = "Trần Thị Bình", Email = "binh@example.com", PendingEmail = "binh@example.com"
        });

        await Handler(fixture).Handle(new(batch.Id, batch.UpdatedAt), CancellationToken.None);

        var students = fixture.Users.Where(user => user.Role == UserRole.Student).ToArray();
        Assert.Equal(2, students.Length);
        Assert.Equal(2, students.Select(user => user.ActivationToken).Distinct().Count());
        Assert.All(students, user => Assert.Equal(UserStatus.Pending, user.Status));
        Assert.All(batch.Rows, row => Assert.Null(row.PendingEmail));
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
            new(batch.Id, batch.UpdatedAt), CancellationToken.None));

        Assert.Equal(ImportBatchStatus.Pending, batch.Status);
        Assert.Single(fixture.Users);
        fixture.VerifyNoSave();
    }

    [Theory]
    [InlineData(UserStatus.Inactive)]
    [InlineData(UserStatus.Pending)]
    public async Task Handle_ReviewerIsNotActive_RejectsWithoutWriting(UserStatus status)
    {
        var fixture = new StudentImportTestFixture(UserRole.Coordinator);
        fixture.Actor.Status = status;
        var batch = fixture.AddBatch(ownerId: 42);

        await Assert.ThrowsAsync<ForbiddenAccessException>(() => Handler(fixture).Handle(
            new(batch.Id, batch.UpdatedAt), CancellationToken.None));

        fixture.VerifyNoSave();
    }

    [Fact]
    public async Task Handle_BatchDoesNotExist_ReturnsNotFound()
    {
        var fixture = new StudentImportTestFixture(UserRole.Coordinator);

        await Assert.ThrowsAsync<NotFoundException>(() => Handler(fixture).Handle(
            new(999, StudentImportTestFixture.Now), CancellationToken.None));

        fixture.VerifyNoSave();
    }

    [Theory]
    [InlineData(ImportBatchStatus.Approved)]
    [InlineData(ImportBatchStatus.Rejected)]
    public async Task Handle_BatchAlreadyReviewed_ConflictsWithoutCreatingAccounts(ImportBatchStatus status)
    {
        var fixture = new StudentImportTestFixture(UserRole.Coordinator);
        var batch = fixture.AddBatch(ownerId: 42, status: status);

        await Assert.ThrowsAsync<ConflictException>(() => Handler(fixture).Handle(
            new(batch.Id, batch.UpdatedAt), CancellationToken.None));

        Assert.Equal(status, batch.Status);
        Assert.Single(fixture.Users);
        fixture.VerifyNoSave();
    }

    [Fact]
    public async Task Handle_ExpectedVersionIsStale_ConflictsWithoutCreatingAccounts()
    {
        var fixture = new StudentImportTestFixture(UserRole.Coordinator);
        var batch = fixture.AddBatch(ownerId: 42);

        await Assert.ThrowsAsync<ConflictException>(() => Handler(fixture).Handle(
            new(batch.Id, batch.UpdatedAt.AddMinutes(-1)), CancellationToken.None));

        Assert.Equal(ImportBatchStatus.Pending, batch.Status);
        Assert.Single(fixture.Users);
        Assert.NotNull(Assert.Single(batch.Rows).PendingEmail);
        fixture.VerifyNoSave();
    }

    [Theory]
    [InlineData(UserStatus.Active)]
    [InlineData(UserStatus.Inactive)]
    [InlineData(UserStatus.Pending)]
    public async Task Handle_OneEmailAlreadyExists_CreatesOnlyAvailableStudentAndSkipsExisting(UserStatus status)
    {
        var fixture = new StudentImportTestFixture(UserRole.Coordinator);
        var batch = fixture.AddBatch(ownerId: 42);
        var duplicateRow = batch.Rows.Single();
        fixture.Users.Add(new User { Id = 90, Email = duplicateRow.Email.ToUpperInvariant(), Status = status, Role = UserRole.Mentor });
        batch.TotalRecords = 2;
        var availableRow = new ImportBatchRow
        {
            Id = 101, ImportBatchId = batch.Id, ImportBatch = batch, SourceRowNumber = 3,
            FullName = "Available", Email = "available@example.com", PendingEmail = "available@example.com"
        };
        batch.Rows.Add(availableRow);

        await Handler(fixture).Handle(
            new(batch.Id, batch.UpdatedAt), CancellationToken.None);

        Assert.Equal(ImportBatchStatus.Approved, batch.Status);
        Assert.Null(duplicateRow.CreatedUserId);
        Assert.Null(duplicateRow.CreatedUser);
        Assert.Null(duplicateRow.PendingEmail);
        Assert.Null(availableRow.PendingEmail);
        Assert.NotNull(availableRow.CreatedUser);
        Assert.Equal("available@example.com", availableRow.CreatedUser.Email);
        Assert.Equal(3, fixture.Users.Count);
        var outboxJob = Assert.Single(fixture.OutboxJobs);
        Assert.Equal("available@example.com", outboxJob.ToEmail);
        fixture.OutboxProcessor.Verify(processor => processor.Trigger(), Times.Once);
    }

    [Fact]
    public async Task Handle_AllEmailsAlreadyExist_ApprovesBatchWithZeroNewAccountsAndSendsNoEmails()
    {
        var fixture = new StudentImportTestFixture(UserRole.Coordinator);
        var batch = fixture.AddBatch(ownerId: 42);
        var duplicateRow = batch.Rows.Single();
        fixture.Users.Add(new User { Id = 90, Email = duplicateRow.Email.ToLowerInvariant(), Status = UserStatus.Active, Role = UserRole.Student });

        await Handler(fixture).Handle(
            new(batch.Id, batch.UpdatedAt), CancellationToken.None);

        Assert.Equal(ImportBatchStatus.Approved, batch.Status);
        Assert.Null(duplicateRow.CreatedUserId);
        Assert.Null(duplicateRow.PendingEmail);
        Assert.Equal(2, fixture.Users.Count);
        Assert.Empty(fixture.OutboxJobs);
        fixture.OutboxProcessor.Verify(processor => processor.Trigger(), Times.Never);
    }

    [Fact]
    public async Task Handle_DatabaseDetectsConcurrentReview_ReportsConflictAndDoesNotSendEmails()
    {
        var fixture = new StudentImportTestFixture(UserRole.Coordinator);
        var batch = fixture.AddBatch(ownerId: 42);
        fixture.Context.Setup(context => context.SaveChangesAsync(It.IsAny<CancellationToken>()))
            .ThrowsAsync(new DbUpdateConcurrencyException("Another reviewer won."));

        await Assert.ThrowsAnyAsync<ConflictException>(() => Handler(fixture).Handle(
            new(batch.Id, batch.UpdatedAt), CancellationToken.None));

        fixture.OutboxProcessor.Verify(processor => processor.Trigger(), Times.Never);
    }

    [Fact]
    public async Task Handle_CommitFails_DoesNotSendActivationEmails()
    {
        var fixture = new StudentImportTestFixture(UserRole.Coordinator);
        var batch = fixture.AddBatch(ownerId: 42);
        fixture.Context.Setup(context => context.SaveChangesAsync(It.IsAny<CancellationToken>()))
            .ThrowsAsync(new DbUpdateException("Database unavailable."));

        await Assert.ThrowsAsync<DbUpdateException>(() => Handler(fixture).Handle(
            new(batch.Id, batch.UpdatedAt), CancellationToken.None));

        fixture.OutboxProcessor.Verify(processor => processor.Trigger(), Times.Never);
    }

    [Fact]
    public async Task Handle_Success_EnrichesAuditBeforeSaveAndQueuesEmailOnlyAfterCommit()
    {
        var fixture = new StudentImportTestFixture(UserRole.Coordinator);
        var batch = fixture.AddBatch(ownerId: 42);
        var committed = false;
        fixture.Context.Setup(context => context.SaveChangesAsync(It.IsAny<CancellationToken>()))
            .Callback(() =>
            {
                Assert.Equal(batch.Id.ToString(), fixture.AuditScope.Current!.EntityId);
                Assert.False(string.IsNullOrWhiteSpace(fixture.AuditScope.Current.Details));
                committed = true;
            }).ReturnsAsync(1);
        fixture.OutboxProcessor.Setup(processor => processor.Trigger())
            .Callback(() => Assert.True(committed));

        await Handler(fixture).Handle(new(batch.Id, batch.UpdatedAt), CancellationToken.None);

        Assert.Single(fixture.OutboxJobs);
        fixture.OutboxProcessor.Verify(processor => processor.Trigger(), Times.Once);
    }

    [Fact]
    public async Task Handle_ReviewerApproves_CreatesTransactionalOutboxEmailJobAndTriggersProcessor()
    {
        var fixture = new StudentImportTestFixture(UserRole.Coordinator);
        var batch = fixture.AddBatch(ownerId: 42);

        await Handler(fixture).Handle(new(batch.Id, batch.UpdatedAt), CancellationToken.None);

        var outboxJob = Assert.Single(fixture.OutboxJobs);
        Assert.Equal("student10@example.com", outboxJob.ToEmail);
        Assert.Equal(OutboxEmailStatus.Pending, outboxJob.Status);
        Assert.Contains("auth/setup-password?token=", outboxJob.Body);
        Assert.Equal(0, outboxJob.RetryCount);
        fixture.OutboxProcessor.Verify(processor => processor.Trigger(), Times.Once);
    }

    [Fact]
    public async Task Handle_UpdateExistingProfilesEnabled_UpdatesProfileWithoutReplacingAccount()
    {
        // Arrange
        var fixture = new StudentImportTestFixture(UserRole.Coordinator);
        var batch = fixture.AddBatch(ownerId: 42);
        var row = Assert.Single(batch.Rows);
        var existing = AddExistingStudent(fixture, row.Email.ToUpperInvariant());

        // Act
        var result = await Handler(fixture).Handle(new(batch.Id, batch.UpdatedAt, true), CancellationToken.None);

        // Assert
        Assert.Equal(ImportBatchStatus.Approved, result.Status);
        Assert.Equal(row.FullName, existing.FullName);
        Assert.Equal(row.Phone, existing.Phone);
        Assert.Equal(StudentImportTestFixture.Now, existing.UpdatedAt);
        Assert.Equal(90, existing.Id);
        Assert.Equal(UserRole.Student, existing.Role);
        Assert.Equal(UserStatus.Active, existing.Status);
        Assert.Equal("existing-password-hash", existing.PasswordHash);
        Assert.Equal("existing-token", existing.ActivationToken);
        Assert.Null(row.CreatedUser);
        Assert.Null(row.CreatedUserId);
        Assert.Null(row.PendingEmail);
        Assert.Equal(2, fixture.Users.Count);
        Assert.Empty(fixture.OutboxJobs);
        fixture.OutboxProcessor.Verify(processor => processor.Trigger(), Times.Never);
        fixture.Context.Verify(context => context.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task Handle_UpdateExistingProfilesDisabled_PreservesExistingProfile()
    {
        // Arrange
        var fixture = new StudentImportTestFixture(UserRole.Coordinator);
        var batch = fixture.AddBatch(ownerId: 42);
        var row = Assert.Single(batch.Rows);
        var existing = AddExistingStudent(fixture, row.Email);
        var updatedAt = existing.UpdatedAt;

        // Act
        await Handler(fixture).Handle(new(batch.Id, batch.UpdatedAt, false), CancellationToken.None);

        // Assert
        Assert.Equal(ImportBatchStatus.Approved, batch.Status);
        Assert.Equal("Existing name", existing.FullName);
        Assert.Equal("0911111111", existing.Phone);
        Assert.Equal(updatedAt, existing.UpdatedAt);
        Assert.Null(row.PendingEmail);
        Assert.Null(row.CreatedUserId);
        Assert.Empty(fixture.OutboxJobs);
        fixture.OutboxProcessor.Verify(processor => processor.Trigger(), Times.Never);
    }

    [Fact]
    public async Task Handle_ImportedPhoneMissing_PreservesExistingPhoneDuringProfileUpdate()
    {
        // Arrange
        var fixture = new StudentImportTestFixture(UserRole.Coordinator);
        var batch = fixture.AddBatch(ownerId: 42);
        var row = Assert.Single(batch.Rows);
        row.Phone = null;
        var existing = AddExistingStudent(fixture, row.Email);

        // Act
        await Handler(fixture).Handle(new(batch.Id, batch.UpdatedAt, true), CancellationToken.None);

        // Assert
        Assert.Equal(ImportBatchStatus.Approved, batch.Status);
        Assert.Equal(row.FullName, existing.FullName);
        Assert.Equal("0911111111", existing.Phone);
        Assert.Equal(StudentImportTestFixture.Now, existing.UpdatedAt);
        Assert.Empty(fixture.OutboxJobs);
        fixture.OutboxProcessor.Verify(processor => processor.Trigger(), Times.Never);
    }

    [Fact]
    public async Task Handle_UpdateExistingProfilesEnabled_DoesNotOverwriteNonStudentAccount()
    {
        var fixture = new StudentImportTestFixture(UserRole.Coordinator);
        var batch = fixture.AddBatch(ownerId: 42);
        var row = Assert.Single(batch.Rows);
        var existing = new User
        {
            Id = 90, Email = row.Email, FullName = "Mentor name", Phone = "0911111111",
            Role = UserRole.Mentor, Status = UserStatus.Active,
            UpdatedAt = StudentImportTestFixture.Now.AddDays(-2)
        };
        fixture.Users.Add(existing);

        await Handler(fixture).Handle(new(batch.Id, batch.UpdatedAt, true), CancellationToken.None);

        Assert.Equal("Mentor name", existing.FullName);
        Assert.Equal("0911111111", existing.Phone);
        Assert.Equal(StudentImportTestFixture.Now.AddDays(-2), existing.UpdatedAt);
        Assert.Null(row.CreatedUserId);
        Assert.Null(row.PendingEmail);
        Assert.Equal(ImportBatchStatus.Approved, batch.Status);
        Assert.Empty(fixture.OutboxJobs);
        fixture.OutboxProcessor.Verify(processor => processor.Trigger(), Times.Never);
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task Review_CancelledBatch_RejectsWithoutChangingDecision(bool approve)
    {
        // Arrange
        var fixture = new StudentImportTestFixture(UserRole.Coordinator);
        var batch = fixture.AddBatch(ownerId: 42, status: ImportBatchStatus.Cancelled);

        // Act
        await Assert.ThrowsAsync<ConflictException>(async () =>
        {
            if (approve)
                await Handler(fixture).Handle(new(batch.Id, batch.UpdatedAt), CancellationToken.None);
            else
                await new RejectImportBatchCommandHandler(fixture.Context.Object, fixture.CurrentUser.Object,
                    fixture.Clock.Object, fixture.AuditScope).Handle(new(batch.Id, batch.UpdatedAt, "Invalid list"), CancellationToken.None);
        });

        // Assert
        Assert.Equal(ImportBatchStatus.Cancelled, batch.Status);
        Assert.Null(batch.ReviewedById);
        Assert.Null(batch.ReviewedAt);
        Assert.Single(fixture.Users);
        Assert.Empty(fixture.OutboxJobs);
        fixture.OutboxProcessor.Verify(processor => processor.Trigger(), Times.Never);
        fixture.VerifyNoSave();
    }

    private static User AddExistingStudent(StudentImportTestFixture fixture, string email)
    {
        var user = new User
        {
            Id = 90, Email = email, FullName = "Existing name", Phone = "0911111111",
            Role = UserRole.Student, Status = UserStatus.Active,
            PasswordHash = "existing-password-hash", ActivationToken = "existing-token",
            UpdatedAt = StudentImportTestFixture.Now.AddDays(-2)
        };
        fixture.Users.Add(user);
        return user;
    }

    private static ApproveImportBatchCommandHandler Handler(StudentImportTestFixture fixture) => new(
        fixture.Context.Object, fixture.CurrentUser.Object, fixture.Clock.Object, fixture.AuditScope,
        fixture.UrlService.Object, fixture.OutboxProcessor.Object,
        Mock.Of<Microsoft.Extensions.Logging.ILogger<ApproveImportBatchCommandHandler>>());
}
