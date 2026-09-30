using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.StudentImports.Commands.ApproveImportBatch;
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
        var dispatcher = new Mock<IStudentImportEmailDispatcher>();
        IReadOnlyList<StudentImportActivationEmail>? emails = null;
        dispatcher.Setup(service => service.Queue(It.IsAny<IReadOnlyList<StudentImportActivationEmail>>()))
            .Callback<IReadOnlyList<StudentImportActivationEmail>>(jobs => emails = jobs);

        await Handler(fixture, dispatcher).Handle(new(batch.Id, batch.UpdatedAt), CancellationToken.None);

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
        var email = Assert.Single(emails!);
        Assert.Equal(student.Id, email.UserId);
        Assert.Equal(student.Email, email.Email);
        Assert.Equal(student.ActivationToken, email.ActivationToken);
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
        var dispatcher = new Mock<IStudentImportEmailDispatcher>();
        IReadOnlyList<StudentImportActivationEmail>? emails = null;
        dispatcher.Setup(service => service.Queue(It.IsAny<IReadOnlyList<StudentImportActivationEmail>>()))
            .Callback<IReadOnlyList<StudentImportActivationEmail>>(jobs => emails = jobs);

        await Handler(fixture, dispatcher).Handle(
            new(batch.Id, batch.UpdatedAt), CancellationToken.None);

        Assert.Equal(ImportBatchStatus.Approved, batch.Status);
        Assert.Null(duplicateRow.CreatedUserId);
        Assert.Null(duplicateRow.CreatedUser);
        Assert.Null(duplicateRow.PendingEmail);
        Assert.Null(availableRow.PendingEmail);
        Assert.NotNull(availableRow.CreatedUser);
        Assert.Equal("available@example.com", availableRow.CreatedUser.Email);
        Assert.Equal(3, fixture.Users.Count);
        var email = Assert.Single(emails!);
        Assert.Equal("available@example.com", email.Email);
    }

    [Fact]
    public async Task Handle_AllEmailsAlreadyExist_ApprovesBatchWithZeroNewAccountsAndSendsNoEmails()
    {
        var fixture = new StudentImportTestFixture(UserRole.Coordinator);
        var batch = fixture.AddBatch(ownerId: 42);
        var duplicateRow = batch.Rows.Single();
        fixture.Users.Add(new User { Id = 90, Email = duplicateRow.Email.ToLowerInvariant(), Status = UserStatus.Active, Role = UserRole.Student });
        var dispatcher = new Mock<IStudentImportEmailDispatcher>();

        await Handler(fixture, dispatcher).Handle(
            new(batch.Id, batch.UpdatedAt), CancellationToken.None);

        Assert.Equal(ImportBatchStatus.Approved, batch.Status);
        Assert.Null(duplicateRow.CreatedUserId);
        Assert.Null(duplicateRow.PendingEmail);
        Assert.Equal(2, fixture.Users.Count);
        dispatcher.Verify(service => service.Queue(It.IsAny<IReadOnlyList<StudentImportActivationEmail>>()), Times.Never);
    }

    [Fact]
    public async Task Handle_DatabaseDetectsConcurrentReview_ReportsConflictAndDoesNotSendEmails()
    {
        var fixture = new StudentImportTestFixture(UserRole.Coordinator);
        var batch = fixture.AddBatch(ownerId: 42);
        var dispatcher = new Mock<IStudentImportEmailDispatcher>();
        fixture.Context.Setup(context => context.SaveChangesAsync(It.IsAny<CancellationToken>()))
            .ThrowsAsync(new DbUpdateConcurrencyException("Another reviewer won."));

        await Assert.ThrowsAnyAsync<ConflictException>(() => Handler(fixture, dispatcher).Handle(
            new(batch.Id, batch.UpdatedAt), CancellationToken.None));

        dispatcher.Verify(service => service.Queue(It.IsAny<IReadOnlyList<StudentImportActivationEmail>>()), Times.Never);
    }

    [Fact]
    public async Task Handle_CommitFails_DoesNotSendActivationEmails()
    {
        var fixture = new StudentImportTestFixture(UserRole.Coordinator);
        var batch = fixture.AddBatch(ownerId: 42);
        var dispatcher = new Mock<IStudentImportEmailDispatcher>();
        fixture.Context.Setup(context => context.SaveChangesAsync(It.IsAny<CancellationToken>()))
            .ThrowsAsync(new DbUpdateException("Database unavailable."));

        await Assert.ThrowsAsync<DbUpdateException>(() => Handler(fixture, dispatcher).Handle(
            new(batch.Id, batch.UpdatedAt), CancellationToken.None));

        dispatcher.Verify(service => service.Queue(It.IsAny<IReadOnlyList<StudentImportActivationEmail>>()), Times.Never);
    }

    [Fact]
    public async Task Handle_Success_EnrichesAuditBeforeSaveAndQueuesEmailOnlyAfterCommit()
    {
        var fixture = new StudentImportTestFixture(UserRole.Coordinator);
        var batch = fixture.AddBatch(ownerId: 42);
        var dispatcher = new Mock<IStudentImportEmailDispatcher>();
        var committed = false;
        fixture.Context.Setup(context => context.SaveChangesAsync(It.IsAny<CancellationToken>()))
            .Callback(() =>
            {
                Assert.Equal(batch.Id.ToString(), fixture.AuditScope.Current!.EntityId);
                Assert.False(string.IsNullOrWhiteSpace(fixture.AuditScope.Current.Details));
                committed = true;
            }).ReturnsAsync(1);
        dispatcher.Setup(service => service.Queue(It.IsAny<IReadOnlyList<StudentImportActivationEmail>>()))
            .Callback(() => Assert.True(committed));

        await Handler(fixture, dispatcher).Handle(new(batch.Id, batch.UpdatedAt), CancellationToken.None);

        dispatcher.Verify(service => service.Queue(It.IsAny<IReadOnlyList<StudentImportActivationEmail>>()), Times.Once);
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
        Assert.Contains("first-login?token=", outboxJob.Body);
        Assert.Equal(0, outboxJob.RetryCount);
        fixture.OutboxProcessor.Verify(processor => processor.Trigger(), Times.Once);
    }

    private static ApproveImportBatchCommandHandler Handler(
        StudentImportTestFixture fixture,
        Mock<IStudentImportEmailDispatcher>? dispatcher = null) => new(
            fixture.Context.Object, fixture.CurrentUser.Object, fixture.Clock.Object, fixture.AuditScope,
            (dispatcher ?? new Mock<IStudentImportEmailDispatcher>()).Object,
            fixture.UrlService.Object, fixture.OutboxProcessor.Object);
}
