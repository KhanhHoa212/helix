using Helix.UnitTests.TestSupport;
using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Notifications;
using Helix.Application.Features.StudentImports.Commands.ReviewImportBatch;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using Moq;

namespace Helix.UnitTests.Features.StudentImports;

public class ReviewImportBatchTests
{
    [Fact]
    public async Task Handle_CoordinatorAcceptsNewPendingStudent_ActivatesAccountGenerates72hTokenAndEnrollsStudent()
    {
        // Arrange
        var fixture = new StudentImportTestFixture(UserRole.Coordinator);
        var targetClass = fixture.AddClass(id: 5, name: "ENG101-01", capacity: 30);
        var batch = fixture.AddBatch(id: 20, ownerId: 42, classId: targetClass.Id);
        var row = Assert.Single(batch.Rows);

        var pendingUser = new User
        {
            Id = 100,
            Email = row.Email,
            FullName = row.FullName,
            Phone = row.Phone,
            Role = UserRole.Student,
            Status = UserStatus.Pending
        };
        fixture.Users.Add(pendingUser);
        row.CreatedUserId = pendingUser.Id;
        row.CreatedUser = pendingUser;

        var command = new ReviewImportBatchCommand(
            BatchId: batch.Id,
            ExpectedUpdatedAt: batch.UpdatedAt,
            RowDecisions: [new ReviewImportBatchRowDecision(row.Id, Accept: true)]);

        // Act
        var result = await Handler(fixture).Handle(command, CancellationToken.None);

        // Assert (Q2: Account becomes Active immediately, 72h password setup token generated)
        Assert.Equal(UserStatus.Active, pendingUser.Status);
        Assert.NotNull(pendingUser.ActivationToken);
        Assert.Equal(StudentImportTestFixture.Now.AddHours(72), pendingUser.ActivationTokenExpiresAt);

        // Enrollment created atomically
        var enrollment = Assert.Single(fixture.Enrollments);
        Assert.Equal(pendingUser.Id, enrollment.StudentId);
        Assert.Equal(targetClass.Id, enrollment.ClassId);
        Assert.Equal(EnrollmentStatus.Active, enrollment.Status);
        Assert.Equal(row.EnrollmentId, enrollment.Id);

        // Outbox password setup job created
        var emailJob = Assert.Single(fixture.OutboxJobs);
        Assert.Equal(pendingUser.Email, emailJob.ToEmail);
        OneTimeTokenAssert.EmailCarriesRawTokenFor(pendingUser.ActivationToken, emailJob.Body);
        fixture.OutboxProcessor.Verify(p => p.Trigger(), Times.Once);

        // Row review status
        Assert.Equal(ImportRowReviewStatus.Accepted, row.ReviewStatus);
        Assert.Equal(fixture.Actor.Id, row.ReviewedById);
        Assert.Equal(StudentImportTestFixture.Now, row.ReviewedAt);
        Assert.Equal(ImportBatchStatus.Approved, batch.Status);
    }

    [Fact]
    public async Task Handle_CoordinatorAcceptsExistingActiveStudent_KeepsActiveEnrollsAndEmailsClassPlacement()
    {
        // Arrange
        var fixture = new StudentImportTestFixture(UserRole.Coordinator);
        var targetClass = fixture.AddClass(id: 6, name: "ENG101-02", capacity: 30);
        var batch = fixture.AddBatch(id: 21, ownerId: 42, classId: targetClass.Id);
        var row = Assert.Single(batch.Rows);

        var existingActiveUser = new User
        {
            Id = 101,
            Email = row.Email,
            FullName = row.FullName,
            Phone = row.Phone,
            Role = UserRole.Student,
            Status = UserStatus.Active
        };
        fixture.Users.Add(existingActiveUser);
        row.MatchedUserId = existingActiveUser.Id;
        row.MatchedUser = existingActiveUser;

        var command = new ReviewImportBatchCommand(
            BatchId: batch.Id,
            ExpectedUpdatedAt: batch.UpdatedAt,
            RowDecisions: [new ReviewImportBatchRowDecision(row.Id, Accept: true)]);

        // Act
        var result = await Handler(fixture).Handle(command, CancellationToken.None);

        // Assert
        Assert.Equal(UserStatus.Active, existingActiveUser.Status);
        Assert.Null(existingActiveUser.ActivationToken);
        // No activation email for an existing active account, but it is told about the new class.
        var job = Assert.Single(fixture.OutboxJobs);
        Assert.Equal(existingActiveUser.Email, job.ToEmail);
        Assert.Contains(targetClass.Name, job.Subject);
        Assert.Contains("https://helix.test/login", job.Body);
        Assert.DoesNotContain("setup-password", job.Body);
        fixture.OutboxProcessor.Verify(p => p.Trigger(), Times.Once);

        var enrollment = Assert.Single(fixture.Enrollments);
        Assert.Equal(existingActiveUser.Id, enrollment.StudentId);
        Assert.Equal(targetClass.Id, enrollment.ClassId);
        Assert.Equal(ImportRowReviewStatus.Accepted, row.ReviewStatus);
    }

    [Fact]
    public async Task Handle_CoordinatorAcceptsReusedPendingStudent_ActivatesAccountGeneratesTokenAndEnrollsStudent()
    {
        // Arrange: Student was previously created in Pending status by another batch and reused (MatchedUserId)
        var fixture = new StudentImportTestFixture(UserRole.Coordinator);
        var targetClass = fixture.AddClass(id: 61, name: "ENG101-02B", capacity: 30);
        var batch = fixture.AddBatch(id: 211, ownerId: 42, classId: targetClass.Id);
        var row = Assert.Single(batch.Rows);
        row.FullName = "Nguyễn Văn Mới Nhất";

        var reusedPendingUser = new User
        {
            Id = 1011,
            Email = row.Email,
            FullName = "Nguyễn Văn Cũ",
            Phone = "0900000000",
            Role = UserRole.Student,
            Status = UserStatus.Pending
        };
        fixture.Users.Add(reusedPendingUser);
        row.MatchedUserId = reusedPendingUser.Id;
        row.MatchedUser = reusedPendingUser;

        var command = new ReviewImportBatchCommand(
            BatchId: batch.Id,
            ExpectedUpdatedAt: batch.UpdatedAt,
            RowDecisions: [new ReviewImportBatchRowDecision(row.Id, Accept: true, UpdatePhone: true)]);

        // Act
        var result = await Handler(fixture).Handle(command, CancellationToken.None);

        // Assert: Pending account is activated, token generated, email sent, name updated
        Assert.Equal(UserStatus.Active, reusedPendingUser.Status);
        Assert.NotNull(reusedPendingUser.ActivationToken);
        Assert.Equal(StudentImportTestFixture.Now.AddHours(72), reusedPendingUser.ActivationTokenExpiresAt);
        Assert.Equal("Nguyễn Văn Mới Nhất", reusedPendingUser.FullName);
        Assert.Equal(row.Phone, reusedPendingUser.Phone);

        var emailJob = Assert.Single(fixture.OutboxJobs);
        Assert.Equal(reusedPendingUser.Email, emailJob.ToEmail);
        OneTimeTokenAssert.EmailCarriesRawTokenFor(reusedPendingUser.ActivationToken, emailJob.Body);
        fixture.OutboxProcessor.Verify(p => p.Trigger(), Times.Once);

        var enrollment = Assert.Single(fixture.Enrollments);
        Assert.Equal(reusedPendingUser.Id, enrollment.StudentId);
        Assert.Equal(targetClass.Id, enrollment.ClassId);
        Assert.Equal(ImportRowReviewStatus.Accepted, row.ReviewStatus);
    }

    [Fact]
    public async Task Handle_NotificationSaveFails_DoesNotRollbackCommittedReviewAndLogsError()
    {
        // Arrange
        var fixture = new StudentImportTestFixture(UserRole.Coordinator);
        var targetClass = fixture.AddClass(id: 62, name: "ENG101-02C", capacity: 30);
        var batch = fixture.AddBatch(id: 212, ownerId: 42, classId: targetClass.Id);
        var row = Assert.Single(batch.Rows);

        var user = new User
        {
            Id = 1012,
            Email = row.Email,
            FullName = row.FullName,
            Role = UserRole.Student,
            Status = UserStatus.Active
        };
        fixture.Users.Add(user);
        row.MatchedUserId = user.Id;
        row.MatchedUser = user;

        var saveCount = 0;
        fixture.Context.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()))
            .Returns<CancellationToken>(ct =>
            {
                saveCount++;
                // The first save is inside the business transaction (succeeds)
                if (saveCount == 1) return Task.FromResult(1);
                // Subsequent saves are for notifications (simulate DB failure)
                throw new DbUpdateException("Notification persistence failure");
            });

        var command = new ReviewImportBatchCommand(
            BatchId: batch.Id,
            ExpectedUpdatedAt: batch.UpdatedAt,
            RowDecisions: [new ReviewImportBatchRowDecision(row.Id, Accept: true)]);

        // Act: should not throw exception
        var result = await Handler(fixture).Handle(command, CancellationToken.None);

        // Assert: review succeeded despite notification failure
        Assert.Equal(ImportRowReviewStatus.Accepted, row.ReviewStatus);
        Assert.Single(fixture.Enrollments);
    }

    [Fact]
    public async Task Handle_CoordinatorApprovesNameUpdateAndPhoneUpdateIndependently()
    {
        // Arrange (Q1: Name and phone updates are independent approvals)
        var fixture = new StudentImportTestFixture(UserRole.Coordinator);
        var targetClass = fixture.AddClass(id: 7, name: "ENG101-03", capacity: 30);
        var batch = fixture.AddBatch(id: 22, ownerId: 42, classId: targetClass.Id);
        var row = Assert.Single(batch.Rows);
        row.FullName = "Nguyễn Văn Mới";
        row.Phone = "0988888888";

        var existingUser = new User
        {
            Id = 102,
            Email = row.Email,
            FullName = "Nguyễn Văn Cũ",
            Phone = "0911111111",
            Role = UserRole.Student,
            Status = UserStatus.Active
        };
        fixture.Users.Add(existingUser);
        row.MatchedUserId = existingUser.Id;
        row.MatchedUser = existingUser;

        // Approve Name update, but DO NOT approve Phone update
        var command = new ReviewImportBatchCommand(
            BatchId: batch.Id,
            ExpectedUpdatedAt: batch.UpdatedAt,
            RowDecisions: [new ReviewImportBatchRowDecision(row.Id, Accept: true, UpdateName: true, UpdatePhone: false)]);

        // Act
        await Handler(fixture).Handle(command, CancellationToken.None);

        // Assert: Name is updated to import value, Phone remains unchanged
        Assert.Equal("Nguyễn Văn Mới", existingUser.FullName);
        Assert.Equal("0911111111", existingUser.Phone);
    }

    [Fact]
    public async Task Handle_CoordinatorRejectsUnselectedPendingRows_MarksRowsRejectedAndRemovesRejectedPendingAccount()
    {
        // Arrange (Q3: Selected accounts are accepted; unselected Pending rows become Rejected)
        var fixture = new StudentImportTestFixture(UserRole.Coordinator);
        var targetClass = fixture.AddClass(id: 8, name: "ENG101-04", capacity: 30);
        var batch = fixture.AddBatch(id: 23, ownerId: 42, classId: targetClass.Id);
        batch.TotalRecords = 2;

        var row1 = batch.Rows.First();
        var user1 = new User { Id = 103, Email = row1.Email, FullName = row1.FullName, Role = UserRole.Student, Status = UserStatus.Pending };
        fixture.Users.Add(user1);
        row1.CreatedUserId = user1.Id;
        row1.CreatedUser = user1;

        var row2 = new ImportBatchRow
        {
            Id = 232,
            ImportBatchId = batch.Id,
            ImportBatch = batch,
            SourceRowNumber = 3,
            FullName = "Trần Bị Từ Chối",
            Email = "rejected@example.com",
            ReviewStatus = ImportRowReviewStatus.Pending
        };
        var user2 = new User { Id = 104, Email = row2.Email, FullName = row2.FullName, Role = UserRole.Student, Status = UserStatus.Pending };
        fixture.Users.Add(user2);
        row2.CreatedUserId = user2.Id;
        row2.CreatedUser = user2;
        batch.Rows.Add(row2);
        fixture.Rows.Add(row2);

        // Only select row1 for acceptance; row2 is omitted so it will be rejected automatically
        var command = new ReviewImportBatchCommand(
            BatchId: batch.Id,
            ExpectedUpdatedAt: batch.UpdatedAt,
            RowDecisions: [new ReviewImportBatchRowDecision(row1.Id, Accept: true)]);

        // Act
        await Handler(fixture).Handle(command, CancellationToken.None);

        // Assert
        Assert.Equal(ImportRowReviewStatus.Accepted, row1.ReviewStatus);
        Assert.Equal(ImportRowReviewStatus.Rejected, row2.ReviewStatus);
        Assert.Equal("Rejected by coordinator", row2.RejectionReason);
        Assert.Equal(fixture.Actor.Id, row2.ReviewedById);
        Assert.Equal(StudentImportTestFixture.Now, row2.ReviewedAt);

        // The rejected row's never-activated account is removed; the accepted one is kept and active
        Assert.DoesNotContain(user2, fixture.Users);
        Assert.Null(row2.CreatedUserId);
        Assert.Null(row2.CreatedUser);
        Assert.Contains(user1, fixture.Users);
        Assert.Equal(UserStatus.Active, user1.Status);
        Assert.Contains("1 pending accounts removed", fixture.AuditScope.Current!.Details);
        Assert.Single(fixture.Enrollments, e => e.StudentId == user1.Id);
        Assert.DoesNotContain(fixture.Enrollments, e => e.StudentId == user2.Id);
    }

    [Fact]
    public async Task Handle_ClassCapacityExceeded_ThrowsConflictException()
    {
        // Arrange
        var fixture = new StudentImportTestFixture(UserRole.Coordinator);
        var targetClass = fixture.AddClass(id: 9, name: "ENG101-05", capacity: 1);
        // Already has 1 active enrollment
        var existingEnrollment = new Enrollment
        {
            Id = 50,
            ClassId = targetClass.Id,
            StudentId = 999,
            Status = EnrollmentStatus.Active
        };
        fixture.Enrollments.Add(existingEnrollment);
        targetClass.Enrollments.Add(existingEnrollment);

        var batch = fixture.AddBatch(id: 24, ownerId: 42, classId: targetClass.Id);
        var row = Assert.Single(batch.Rows);
        var user = new User { Id = 105, Email = row.Email, FullName = row.FullName, Role = UserRole.Student, Status = UserStatus.Pending };
        fixture.Users.Add(user);
        row.CreatedUserId = user.Id;
        row.CreatedUser = user;

        var command = new ReviewImportBatchCommand(
            BatchId: batch.Id,
            ExpectedUpdatedAt: batch.UpdatedAt,
            RowDecisions: [new ReviewImportBatchRowDecision(row.Id, Accept: true)]);

        // Act & Assert
        var ex = await Assert.ThrowsAsync<ConflictException>(() => Handler(fixture).Handle(command, CancellationToken.None));
        Assert.Contains("capacity", ex.Message, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public async Task Handle_AcceptIntoDraftProgram_ThrowsConflictWithoutEnrolling()
    {
        var fixture = new StudentImportTestFixture(UserRole.Coordinator);
        var targetClass = fixture.AddClass(id: 31, name: "ENG-DRAFT", capacity: 30);
        targetClass.Course.Program.Status = ProgramStatus.Draft;
        var batch = fixture.AddBatch(id: 41, ownerId: 42, classId: targetClass.Id);
        var row = Assert.Single(batch.Rows);
        var user = new User { Id = 131, Email = row.Email, FullName = row.FullName, Role = UserRole.Student, Status = UserStatus.Pending };
        fixture.Users.Add(user);
        row.CreatedUserId = user.Id;
        row.CreatedUser = user;

        var command = new ReviewImportBatchCommand(
            BatchId: batch.Id,
            ExpectedUpdatedAt: batch.UpdatedAt,
            RowDecisions: [new ReviewImportBatchRowDecision(row.Id, Accept: true)]);

        var ex = await Assert.ThrowsAsync<ConflictException>(() => Handler(fixture).Handle(command, CancellationToken.None));

        Assert.Equal("IMPORT_PROGRAM_NOT_PUBLISHED", ex.Code);
        Assert.Empty(fixture.Enrollments);
        Assert.Equal(UserStatus.Pending, user.Status);
        Assert.Equal(ImportRowReviewStatus.Pending, row.ReviewStatus);
    }

    [Fact]
    public async Task Handle_RejectAllInDraftProgram_StillCompletesReview()
    {
        // Batches sent to a Draft program before the publish rule existed must not get stuck.
        var fixture = new StudentImportTestFixture(UserRole.Coordinator);
        var targetClass = fixture.AddClass(id: 32, name: "ENG-DRAFT-2", capacity: 30);
        targetClass.Course.Program.Status = ProgramStatus.Draft;
        var batch = fixture.AddBatch(id: 42, ownerId: 42, classId: targetClass.Id);
        var row = Assert.Single(batch.Rows);
        var user = new User { Id = 132, Email = row.Email, FullName = row.FullName, Role = UserRole.Student, Status = UserStatus.Pending };
        fixture.Users.Add(user);
        row.CreatedUserId = user.Id;
        row.CreatedUser = user;

        var command = new ReviewImportBatchCommand(
            BatchId: batch.Id,
            ExpectedUpdatedAt: batch.UpdatedAt,
            RowDecisions: [new ReviewImportBatchRowDecision(row.Id, Accept: false)],
            DefaultRejectionReason: "Program is not published");

        await Handler(fixture).Handle(command, CancellationToken.None);

        Assert.Equal(ImportRowReviewStatus.Rejected, row.ReviewStatus);
        Assert.Equal(ImportBatchStatus.Rejected, batch.Status);
        Assert.Empty(fixture.Enrollments);
    }

    [Fact]
    public async Task Handle_ReviewCompleted_NotificationLinksToRepresentativeBatchDetail()
    {
        var fixture = new StudentImportTestFixture(UserRole.Coordinator);
        var targetClass = fixture.AddClass(id: 33, name: "ENG-LINK", capacity: 30);
        var batch = fixture.AddBatch(id: 43, ownerId: 42, classId: targetClass.Id);
        var row = Assert.Single(batch.Rows);
        var user = new User { Id = 133, Email = row.Email, FullName = row.FullName, Role = UserRole.Student, Status = UserStatus.Pending };
        fixture.Users.Add(user);
        row.CreatedUserId = user.Id;
        row.CreatedUser = user;

        var command = new ReviewImportBatchCommand(
            BatchId: batch.Id,
            ExpectedUpdatedAt: batch.UpdatedAt,
            RowDecisions: [new ReviewImportBatchRowDecision(row.Id, Accept: true)]);

        await Handler(fixture).Handle(command, CancellationToken.None);

        fixture.Publisher.Verify(p => p.Enqueue(
            batch.SubmittedById,
            NotificationType.Enrollment,
            It.IsAny<string>(),
            It.IsAny<string>(),
            "/hope-school-rep/import/history/43"), Times.Once);
    }

    [Fact]
    public async Task Handle_ReviewCompleted_PublishesSummaryNotificationToHopeSchoolRepresentative()
    {
        // Arrange (Q4: Single summary notification to HSR submitter)
        var fixture = new StudentImportTestFixture(UserRole.Coordinator);
        var targetClass = fixture.AddClass(id: 10, name: "ENG101-06", capacity: 30);
        var batch = fixture.AddBatch(id: 25, ownerId: 42, classId: targetClass.Id);
        var row = Assert.Single(batch.Rows);
        var user = new User { Id = 106, Email = row.Email, FullName = row.FullName, Role = UserRole.Student, Status = UserStatus.Pending };
        fixture.Users.Add(user);
        row.CreatedUserId = user.Id;
        row.CreatedUser = user;

        var command = new ReviewImportBatchCommand(
            BatchId: batch.Id,
            ExpectedUpdatedAt: batch.UpdatedAt,
            RowDecisions: [new ReviewImportBatchRowDecision(row.Id, Accept: true)]);

        // Act
        await Handler(fixture).Handle(command, CancellationToken.None);

        // Assert: Enqueued summary notification to HSR submitter
        fixture.Publisher.Verify(p => p.Enqueue(
            batch.SubmittedById,
            NotificationType.Enrollment,
            It.Is<string>(t => t.Contains("duyệt danh sách")),
            It.Is<string>(c => c.Contains("1 chấp thuận")),
            It.IsAny<string>()), Times.Once);
        fixture.Publisher.Verify(p => p.DispatchQueuedRealtimeAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    [Theory]
    [InlineData(UserRole.HopeSchoolRepresentative)]
    [InlineData(UserRole.Mentor)]
    [InlineData(UserRole.Student)]
    public async Task Handle_NonReviewerRole_ThrowsForbiddenAccessException(UserRole role)
    {
        var fixture = new StudentImportTestFixture(role);
        var batch = fixture.AddBatch(id: 26, ownerId: 42);

        var command = new ReviewImportBatchCommand(
            BatchId: batch.Id,
            ExpectedUpdatedAt: batch.UpdatedAt,
            RowDecisions: [new ReviewImportBatchRowDecision(batch.Rows.First().Id, Accept: true)]);

        await Assert.ThrowsAsync<ForbiddenAccessException>(() => Handler(fixture).Handle(command, CancellationToken.None));
        fixture.VerifyNoSave();
    }

    [Fact]
    public async Task Handle_CoordinatorReviewsPendingStudents_InvokesLockUsersAsyncWithDeterministicSortedUserIds()
    {
        // Arrange (P1: User row locking in stable ascending order)
        var fixture = new StudentImportTestFixture(UserRole.Coordinator);
        var targetClass = fixture.AddClass(id: 11, name: "ENG101-07", capacity: 30);
        var batch = fixture.AddBatch(id: 27, ownerId: 42, classId: targetClass.Id);

        var row1 = Assert.Single(batch.Rows);
        var row2 = new ImportBatchRow
        {
            Id = 888,
            ImportBatchId = batch.Id,
            ImportBatch = batch,
            SourceRowNumber = 3,
            FullName = "Bob Student",
            Email = "bob@example.com",
            ReviewStatus = ImportRowReviewStatus.Pending
        };
        batch.Rows.Add(row2);
        fixture.Rows.Add(row2);

        // User IDs in unsorted order (200, 105)
        var user1 = new User { Id = 200, Email = row1.Email, FullName = row1.FullName, Role = UserRole.Student, Status = UserStatus.Pending };
        var user2 = new User { Id = 105, Email = row2.Email, FullName = row2.FullName, Role = UserRole.Student, Status = UserStatus.Pending };
        fixture.Users.AddRange([user1, user2]);
        row1.CreatedUserId = user1.Id;
        row2.CreatedUserId = user2.Id;

        var command = new ReviewImportBatchCommand(
            BatchId: batch.Id,
            ExpectedUpdatedAt: batch.UpdatedAt,
            RowDecisions:
            [
                new ReviewImportBatchRowDecision(row1.Id, Accept: true),
                new ReviewImportBatchRowDecision(row2.Id, Accept: true)
            ]);

        // Act
        await Handler(fixture).Handle(command, CancellationToken.None);

        // Assert: LockUsersAsync must be called with sorted user IDs [105, 200]
        fixture.Context.Verify(c => c.LockUsersAsync(
            It.Is<long[]>(ids => ids.SequenceEqual(new long[] { 105, 200 })),
            It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task Handle_ConcurrentReview_WhenPendingUserAlreadyActivatedByRacingRequest_KeepsTokenAndOnlyAnnouncesClass()
    {
        // Arrange (P1: Only the genuine Pending -> Active transition issues token & email)
        var fixture = new StudentImportTestFixture(UserRole.Coordinator);
        var targetClass = fixture.AddClass(id: 12, name: "ENG101-08", capacity: 30);
        var batch = fixture.AddBatch(id: 28, ownerId: 42, classId: targetClass.Id);
        var row = Assert.Single(batch.Rows);

        const string existingToken = "existing-valid-activation-token";
        var existingExpiry = StudentImportTestFixture.Now.AddHours(70);

        // User was pending at upload time, but was already activated (Active) by another batch
        var user = new User
        {
            Id = 300,
            Email = row.Email,
            FullName = row.FullName,
            Role = UserRole.Student,
            Status = UserStatus.Active,
            ActivationToken = existingToken,
            ActivationTokenExpiresAt = existingExpiry
        };
        fixture.Users.Add(user);
        row.MatchedUserId = user.Id;

        var command = new ReviewImportBatchCommand(
            BatchId: batch.Id,
            ExpectedUpdatedAt: batch.UpdatedAt,
            RowDecisions: [new ReviewImportBatchRowDecision(row.Id, Accept: true)]);

        // Act
        var result = await Handler(fixture).Handle(command, CancellationToken.None);

        // Assert: User remains Active, activation token is NOT touched, NO outbox email job is created
        Assert.Equal(UserStatus.Active, user.Status);
        Assert.Equal(existingToken, user.ActivationToken);
        Assert.Equal(existingExpiry, user.ActivationTokenExpiresAt);
        // Already active: no new activation email, only the "placed in class" email for this class.
        var job = Assert.Single(fixture.OutboxJobs);
        Assert.Contains(targetClass.Name, job.Subject);
        Assert.DoesNotContain("setup-password", job.Body);
        fixture.OutboxProcessor.Verify(p => p.Trigger(), Times.Once);

        // Student is still enrolled into target class
        Assert.Single(fixture.Enrollments, e => e.StudentId == user.Id && e.ClassId == targetClass.Id);
        Assert.Equal(ImportRowReviewStatus.Accepted, row.ReviewStatus);
    }

    [Fact]
    public async Task Handle_TwoBatchesWithSamePendingStudent_ActivatesOnceAndAnnouncesTheSecondClass()
    {
        // Arrange: Student is imported in two batches targeting two different classes (e.g. ENG101-A and ENG101-B)
        var fixture = new StudentImportTestFixture(UserRole.Coordinator);
        var class1 = fixture.AddClass(id: 20, name: "ENG101-A", capacity: 30);
        var class2 = fixture.AddClass(id: 21, name: "ENG101-B", capacity: 30);

        var batch1 = fixture.AddBatch(id: 40, ownerId: 42, classId: class1.Id);
        var row1 = Assert.Single(batch1.Rows);

        var batch2 = fixture.AddBatch(id: 41, ownerId: 42, classId: class2.Id);
        var row2 = Assert.Single(batch2.Rows);

        var pendingUser = new User
        {
            Id = 500,
            Email = row1.Email,
            FullName = row1.FullName,
            Role = UserRole.Student,
            Status = UserStatus.Pending
        };
        fixture.Users.Add(pendingUser);

        row1.CreatedUserId = pendingUser.Id;
        row2.MatchedUserId = pendingUser.Id; // second batch matched the same pending user

        var command1 = new ReviewImportBatchCommand(
            BatchId: batch1.Id,
            ExpectedUpdatedAt: batch1.UpdatedAt,
            RowDecisions: [new ReviewImportBatchRowDecision(row1.Id, Accept: true)]);

        var command2 = new ReviewImportBatchCommand(
            BatchId: batch2.Id,
            ExpectedUpdatedAt: batch2.UpdatedAt,
            RowDecisions: [new ReviewImportBatchRowDecision(row2.Id, Accept: true)]);

        var handler = Handler(fixture);

        // Act 1: Review batch 1
        var result1 = await handler.Handle(command1, CancellationToken.None);

        // Assert 1: Batch 1 activates user and creates initial token & email
        Assert.Equal(UserStatus.Active, pendingUser.Status);
        var generatedToken = pendingUser.ActivationToken;
        Assert.NotNull(generatedToken);
        Assert.Single(fixture.OutboxJobs);
        Assert.Single(fixture.Enrollments, e => e.StudentId == pendingUser.Id && e.ClassId == class1.Id);
        Assert.Equal(ImportRowReviewStatus.Accepted, row1.ReviewStatus);

        // Act 2: Review batch 2 (simulating execution after batch 1 commits)
        var result2 = await handler.Handle(command2, CancellationToken.None);

        // Assert 2: Batch 2 does NOT generate another token or email, preserves original token
        Assert.Equal(UserStatus.Active, pendingUser.Status);
        Assert.Equal(generatedToken, pendingUser.ActivationToken);
        // Still one activation email (token unchanged); the second job announces class 2 only.
        Assert.Equal(2, fixture.OutboxJobs.Count);
        Assert.Contains(class2.Name, fixture.OutboxJobs[1].Subject);
        Assert.DoesNotContain("setup-password", fixture.OutboxJobs[1].Body);
        Assert.Equal(2, fixture.Enrollments.Count(e => e.StudentId == pendingUser.Id));
        Assert.Contains(fixture.Enrollments, e => e.StudentId == pendingUser.Id && e.ClassId == class2.Id);
        Assert.Equal(ImportRowReviewStatus.Accepted, row2.ReviewStatus);
        Assert.Equal(ImportBatchStatus.Approved, batch2.Status);
    }

    [Fact]
    public async Task Handle_NotificationSaveFailsWithTransientException_RetriesAndDispatchesRealtimeWhenPersisted()
    {
        // Arrange (P2: Transient error retries and succeeds)
        var fixture = new StudentImportTestFixture(UserRole.Coordinator);
        var targetClass = fixture.AddClass(id: 13, name: "ENG101-09", capacity: 30);
        var batch = fixture.AddBatch(id: 29, ownerId: 42, classId: targetClass.Id);
        var row = Assert.Single(batch.Rows);
        var user = new User { Id = 301, Email = row.Email, FullName = row.FullName, Role = UserRole.Student, Status = UserStatus.Pending };
        fixture.Users.Add(user);
        row.CreatedUserId = user.Id;

        var command = new ReviewImportBatchCommand(
            BatchId: batch.Id,
            ExpectedUpdatedAt: batch.UpdatedAt,
            RowDecisions: [new ReviewImportBatchRowDecision(row.Id, Accept: true)]);

        var saveCallCount = 0;
        fixture.Context.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()))
            .Returns<CancellationToken>(_ =>
            {
                saveCallCount++;
                // 1st save is for the transaction (enrollment, batch, user) -> succeeds
                if (saveCallCount == 1) return Task.FromResult(1);
                // 2nd save is 1st notification save attempt -> fails with transient TimeoutException
                if (saveCallCount == 2) throw new TimeoutException("Database connection timed out.");
                // 3rd save is retry 2 for notifications -> succeeds
                return Task.FromResult(1);
            });

        var loggerMock = new Mock<ILogger<ReviewImportBatchCommandHandler>>();

        // Act
        var result = await Handler(fixture, loggerMock.Object).Handle(command, CancellationToken.None);

        // Assert: Save was attempted 3 times in total (1 main + 2 notification attempts)
        Assert.Equal(3, saveCallCount);
        // Warning was logged on retry
        loggerMock.Verify(
            x => x.Log(
                LogLevel.Warning,
                It.IsAny<EventId>(),
                It.Is<It.IsAnyType>((v, t) => v.ToString()!.Contains("transient failure saving notifications")),
                It.IsAny<Exception>(),
                It.IsAny<Func<It.IsAnyType, Exception?, string>>()),
            Times.Once);
        // Realtime dispatch was performed once notification persisted
        fixture.Publisher.Verify(p => p.DispatchQueuedRealtimeAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task Handle_NotificationSaveFailsWithNonTransientException_AbortsRetryImmediatelyWithoutRealtimeDispatch()
    {
        // Arrange (P2: Non-transient error does NOT retry, logs error, withholds realtime dispatch)
        var fixture = new StudentImportTestFixture(UserRole.Coordinator);
        var targetClass = fixture.AddClass(id: 14, name: "ENG101-10", capacity: 30);
        var batch = fixture.AddBatch(id: 30, ownerId: 42, classId: targetClass.Id);
        var row = Assert.Single(batch.Rows);
        var user = new User { Id = 302, Email = row.Email, FullName = row.FullName, Role = UserRole.Student, Status = UserStatus.Pending };
        fixture.Users.Add(user);
        row.CreatedUserId = user.Id;

        var command = new ReviewImportBatchCommand(
            BatchId: batch.Id,
            ExpectedUpdatedAt: batch.UpdatedAt,
            RowDecisions: [new ReviewImportBatchRowDecision(row.Id, Accept: true)]);

        var saveCallCount = 0;
        fixture.Context.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()))
            .Returns<CancellationToken>(_ =>
            {
                saveCallCount++;
                // 1st save is for the transaction -> succeeds
                if (saveCallCount == 1) return Task.FromResult(1);
                // 2nd save is notification save -> fails with non-transient error (e.g. InvalidOperationException)
                throw new InvalidOperationException("Fatal configuration or constraint violation.");
            });

        var loggerMock = new Mock<ILogger<ReviewImportBatchCommandHandler>>();

        // Act
        var result = await Handler(fixture, loggerMock.Object).Handle(command, CancellationToken.None);

        // Assert: Save was called exactly 2 times (1 transaction + 1 notification attempt), NO RETRY!
        Assert.Equal(2, saveCallCount);
        // Error was logged
        loggerMock.Verify(
            x => x.Log(
                LogLevel.Error,
                It.IsAny<EventId>(),
                It.Is<It.IsAnyType>((v, t) => v.ToString()!.Contains("Failed to persist notifications")),
                It.IsAny<Exception>(),
                It.IsAny<Func<It.IsAnyType, Exception?, string>>()),
            Times.Once);
        // Realtime dispatch was NOT called
        fixture.Publisher.Verify(p => p.DispatchQueuedRealtimeAsync(It.IsAny<CancellationToken>()), Times.Never);
        // But the review itself succeeded and returned detail!
        Assert.Equal(ImportBatchStatus.Approved, result.Status);
    }

    [Fact]
    public async Task Handle_PostCommitDbQueryFails_ReturnsFallbackDetailFromInMemoryState()
    {
        // Arrange (P2: Post-commit DB failure fallback)
        var fixture = new StudentImportTestFixture(UserRole.Coordinator);
        var targetClass = fixture.AddClass(id: 15, name: "ENG101-11", capacity: 30);
        var batch = fixture.AddBatch(id: 31, ownerId: 42, classId: targetClass.Id);
        var row = Assert.Single(batch.Rows);
        var user = new User { Id = 303, Email = row.Email, FullName = row.FullName, Role = UserRole.Student, Status = UserStatus.Pending };
        fixture.Users.Add(user);
        row.CreatedUserId = user.Id;

        var command = new ReviewImportBatchCommand(
            BatchId: batch.Id,
            ExpectedUpdatedAt: batch.UpdatedAt,
            RowDecisions: [new ReviewImportBatchRowDecision(row.Id, Accept: true)]);

        // Make the post-commit DB query throw (e.g. transient disconnect)
        var queryCount = 0;
        fixture.Context.Setup(c => c.ImportBatches).Returns(() =>
        {
            queryCount++;
            if (queryCount <= 1) return fixture.BatchSet.Object;
            throw new DbUpdateException("Connection lost while querying detail after commit.");
        });

        var loggerMock = new Mock<ILogger<ReviewImportBatchCommandHandler>>();

        // Act
        var result = await Handler(fixture, loggerMock.Object).Handle(command, CancellationToken.None);

        // Assert: Handler caught exception, logged warning, and returned mapped detail DTO without throwing 500!
        loggerMock.Verify(
            x => x.Log(
                LogLevel.Warning,
                It.IsAny<EventId>(),
                It.Is<It.IsAnyType>((v, t) => v.ToString()!.Contains("Failed to reload import batch")),
                It.IsAny<Exception>(),
                It.IsAny<Func<It.IsAnyType, Exception?, string>>()),
            Times.Once);

        Assert.NotNull(result);
        Assert.Equal(batch.Id, result.Id);
        Assert.Equal(ImportBatchStatus.Approved, result.Status);
        Assert.Equal(targetClass.Name, result.ClassName);
        Assert.Equal(fixture.Actor.FullName, result.ReviewedByName);
        Assert.Equal(batch.SubmittedBy.FullName, result.SubmittedByName);
        var resultRow = Assert.Single(result.Rows);
        Assert.Equal(ImportRowReviewStatus.Accepted, resultRow.ReviewStatus);
        Assert.Equal(fixture.Actor.FullName, resultRow.ReviewedByName);
    }

    [Fact]
    public async Task Handle_CoordinatorRejectsAllRows_BatchTransitionsToRejectedWithNonEmptyRejectionReason()
    {
        // Arrange
        var fixture = new StudentImportTestFixture(UserRole.Coordinator);
        var targetClass = fixture.AddClass(id: 7, name: "ENG101-03", capacity: 30);
        var batch = fixture.AddBatch(id: 30, ownerId: 42, classId: targetClass.Id);
        var row = Assert.Single(batch.Rows);
        row.PendingEmail = row.Email;

        var command = new ReviewImportBatchCommand(
            BatchId: batch.Id,
            ExpectedUpdatedAt: batch.UpdatedAt,
            RowDecisions: [new ReviewImportBatchRowDecision(row.Id, Accept: false, RejectionReason: "Student already graduated")],
            DefaultRejectionReason: "Batch review completed - all rejected");

        // Act
        var result = await Handler(fixture).Handle(command, CancellationToken.None);

        // Assert: Satisfies ck_import_batches_review DB constraint
        Assert.Equal(ImportBatchStatus.Rejected, batch.Status);
        Assert.NotNull(batch.RejectionReason);
        Assert.NotEmpty(batch.RejectionReason);
        Assert.Equal("Batch review completed - all rejected", batch.RejectionReason);
        Assert.Equal(fixture.Actor.Id, batch.ReviewedById);
        Assert.Equal(StudentImportTestFixture.Now, batch.ReviewedAt);

        // Row assertions
        Assert.Equal(ImportRowReviewStatus.Rejected, row.ReviewStatus);
        Assert.Equal("Student already graduated", row.RejectionReason);
        Assert.Null(row.PendingEmail); // Reservation released
        Assert.Empty(fixture.Enrollments);
        Assert.Empty(fixture.OutboxJobs);
    }

    [Fact]
    public async Task Handle_AcceptedStudentAlreadyActivelyEnrolled_SkipsRowAndStillEnrollsOtherAcceptedStudent()
    {
        // Arrange: the same student was on two lists for this class; the first list was reviewed already
        var fixture = new StudentImportTestFixture(UserRole.Coordinator);
        var targetClass = fixture.AddClass(id: 70, name: "ENG101-SKIP", capacity: 30);
        var batch = fixture.AddBatch(id: 80, ownerId: 42, classId: targetClass.Id);
        batch.TotalRecords = 2;

        var enrolledRow = Assert.Single(batch.Rows);
        enrolledRow.FullName = "Tên Mới Từ Danh Sách";
        enrolledRow.Phone = "0988888888";
        var enrolledUpdatedAt = StudentImportTestFixture.Now.AddDays(-3);
        var enrolledUser = new User
        {
            Id = 700,
            Email = enrolledRow.Email,
            FullName = "Tên Cũ",
            Phone = "0911111111",
            Role = UserRole.Student,
            Status = UserStatus.Active,
            UpdatedAt = enrolledUpdatedAt
        };
        fixture.Users.Add(enrolledUser);
        enrolledRow.MatchedUserId = enrolledUser.Id;
        var existingEnrollment = new Enrollment
        {
            Id = 70,
            ClassId = targetClass.Id,
            StudentId = enrolledUser.Id,
            Status = EnrollmentStatus.Active
        };
        fixture.Enrollments.Add(existingEnrollment);
        targetClass.Enrollments.Add(existingEnrollment);

        var newRow = new ImportBatchRow
        {
            Id = 802,
            ImportBatchId = batch.Id,
            ImportBatch = batch,
            SourceRowNumber = 3,
            FullName = "Học Viên Mới",
            Email = "new-student@example.com",
            PendingEmail = "new-student@example.com",
            ReviewStatus = ImportRowReviewStatus.Pending
        };
        var newUser = new User { Id = 701, Email = newRow.Email, FullName = newRow.FullName, Role = UserRole.Student, Status = UserStatus.Pending };
        fixture.Users.Add(newUser);
        newRow.CreatedUserId = newUser.Id;
        batch.Rows.Add(newRow);
        fixture.Rows.Add(newRow);

        var command = new ReviewImportBatchCommand(
            BatchId: batch.Id,
            ExpectedUpdatedAt: batch.UpdatedAt,
            RowDecisions:
            [
                new ReviewImportBatchRowDecision(enrolledRow.Id, Accept: true, UpdateName: true, UpdatePhone: true),
                new ReviewImportBatchRowDecision(newRow.Id, Accept: true)
            ]);

        // Act
        await Handler(fixture).Handle(command, CancellationToken.None);

        // Assert: the already enrolled row is skipped with the submit-time reason
        Assert.Equal(ImportRowReviewStatus.Skipped, enrolledRow.ReviewStatus);
        Assert.Equal("Học viên đã tham gia lớp học này.", enrolledRow.RejectionReason);
        Assert.Equal(fixture.Actor.Id, enrolledRow.ReviewedById);
        Assert.Equal(StudentImportTestFixture.Now, enrolledRow.ReviewedAt);
        Assert.Equal(StudentImportTestFixture.Now, enrolledRow.UpdatedAt);
        Assert.Null(enrolledRow.PendingEmail);
        Assert.Null(enrolledRow.Enrollment);

        // No second enrollment and the account is untouched
        Assert.Single(fixture.Enrollments, e => e.StudentId == enrolledUser.Id);
        Assert.Equal("Tên Cũ", enrolledUser.FullName);
        Assert.Equal("0911111111", enrolledUser.Phone);
        Assert.Equal(UserStatus.Active, enrolledUser.Status);
        Assert.Null(enrolledUser.ActivationToken);
        Assert.Equal(enrolledUpdatedAt, enrolledUser.UpdatedAt);

        // The other accepted row is still activated and enrolled; only it gets an email
        Assert.Equal(ImportRowReviewStatus.Accepted, newRow.ReviewStatus);
        Assert.Single(fixture.Enrollments, e => e.StudentId == newUser.Id && e.ClassId == targetClass.Id);
        Assert.Equal(UserStatus.Active, newUser.Status);
        var job = Assert.Single(fixture.OutboxJobs);
        Assert.Equal(newUser.Email, job.ToEmail);
        Assert.Equal(ImportBatchStatus.Approved, batch.Status);

        // Only the newly placed student is notified of the class
        fixture.Publisher.Verify(p => p.EnqueueMany(
            It.Is<IEnumerable<long>>(ids => ids.SequenceEqual(new long[] { newUser.Id })),
            NotificationType.Enrollment,
            It.IsAny<string>(),
            It.IsAny<string>(),
            It.IsAny<string>()), Times.Once);
        fixture.Publisher.Verify(p => p.Enqueue(
            batch.SubmittedById,
            NotificationType.Enrollment,
            It.IsAny<string>(),
            It.Is<string>(c => c.Contains("1 chấp thuận")),
            It.IsAny<string>()), Times.Once);
    }

    [Fact]
    public async Task Handle_FullClassWhereOnlyAcceptedRowIsAlreadyEnrolled_DoesNotThrowCapacityExceeded()
    {
        // Arrange: capacity 1, and the single seat is held by the student being accepted again
        var fixture = new StudentImportTestFixture(UserRole.Coordinator);
        var targetClass = fixture.AddClass(id: 71, name: "ENG101-FULL", capacity: 1);
        var batch = fixture.AddBatch(id: 81, ownerId: 42, classId: targetClass.Id);
        var row = Assert.Single(batch.Rows);
        var user = new User { Id = 710, Email = row.Email, FullName = row.FullName, Role = UserRole.Student, Status = UserStatus.Active };
        fixture.Users.Add(user);
        row.MatchedUserId = user.Id;
        var existingEnrollment = new Enrollment
        {
            Id = 71,
            ClassId = targetClass.Id,
            StudentId = user.Id,
            Status = EnrollmentStatus.Active
        };
        fixture.Enrollments.Add(existingEnrollment);
        targetClass.Enrollments.Add(existingEnrollment);

        var command = new ReviewImportBatchCommand(
            BatchId: batch.Id,
            ExpectedUpdatedAt: batch.UpdatedAt,
            RowDecisions: [new ReviewImportBatchRowDecision(row.Id, Accept: true)]);

        // Act
        await Handler(fixture).Handle(command, CancellationToken.None);

        // Assert
        Assert.Equal(ImportRowReviewStatus.Skipped, row.ReviewStatus);
        Assert.Single(fixture.Enrollments);
        Assert.Empty(fixture.OutboxJobs);
    }

    [Fact]
    public async Task Handle_AllAcceptedRowsAlreadyEnrolled_BatchEndsRejectedWithNonEmptyReason()
    {
        // Arrange
        var fixture = new StudentImportTestFixture(UserRole.Coordinator);
        var targetClass = fixture.AddClass(id: 72, name: "ENG101-ALL", capacity: 30);
        var batch = fixture.AddBatch(id: 82, ownerId: 42, classId: targetClass.Id);
        var row = Assert.Single(batch.Rows);
        var user = new User { Id = 720, Email = row.Email, FullName = row.FullName, Role = UserRole.Student, Status = UserStatus.Active };
        fixture.Users.Add(user);
        row.MatchedUserId = user.Id;
        var existingEnrollment = new Enrollment
        {
            Id = 72,
            ClassId = targetClass.Id,
            StudentId = user.Id,
            Status = EnrollmentStatus.Active
        };
        fixture.Enrollments.Add(existingEnrollment);
        targetClass.Enrollments.Add(existingEnrollment);

        var command = new ReviewImportBatchCommand(
            BatchId: batch.Id,
            ExpectedUpdatedAt: batch.UpdatedAt,
            RowDecisions: [new ReviewImportBatchRowDecision(row.Id, Accept: true)]);

        // Act
        await Handler(fixture).Handle(command, CancellationToken.None);

        // Assert: no accepted row remains, so the batch is Rejected with a reason (ck_import_batches_review)
        Assert.Equal(ImportRowReviewStatus.Skipped, row.ReviewStatus);
        Assert.Equal(ImportBatchStatus.Rejected, batch.Status);
        Assert.False(string.IsNullOrWhiteSpace(batch.RejectionReason));
        Assert.Equal(fixture.Actor.Id, batch.ReviewedById);
        Assert.Equal(StudentImportTestFixture.Now, batch.ReviewedAt);
        Assert.Single(fixture.Enrollments);
        Assert.Empty(fixture.OutboxJobs);
        fixture.OutboxProcessor.Verify(p => p.Trigger(), Times.Never);
    }

    private static ReviewImportBatchCommand AcceptFirstRow(ImportBatch batch, DateTimeOffset? expected = null) => new(
        batch.Id, expected ?? batch.UpdatedAt, [new ReviewImportBatchRowDecision(batch.Rows.First().Id, Accept: true)]);

    [Theory]
    [InlineData(UserStatus.Inactive)]
    [InlineData(UserStatus.Pending)]
    public async Task Handle_ReviewerIsNotActive_ThrowsForbiddenWithoutWriting(UserStatus status)
    {
        var fixture = new StudentImportTestFixture(UserRole.Coordinator);
        fixture.Actor.Status = status;
        var targetClass = fixture.AddClass(id: 5);
        var batch = fixture.AddBatch(ownerId: 42, classId: targetClass.Id);

        await Assert.ThrowsAsync<ForbiddenAccessException>(() => Handler(fixture).Handle(AcceptFirstRow(batch), CancellationToken.None));

        fixture.VerifyNoSave();
    }

    [Fact]
    public async Task Handle_BatchDoesNotExist_ThrowsNotFound()
    {
        var fixture = new StudentImportTestFixture(UserRole.Coordinator);
        var command = new ReviewImportBatchCommand(999, StudentImportTestFixture.Now, [new ReviewImportBatchRowDecision(1, true)]);

        await Assert.ThrowsAsync<NotFoundException>(() => Handler(fixture).Handle(command, CancellationToken.None));

        fixture.VerifyNoSave();
    }

    [Theory]
    [InlineData(ImportBatchStatus.Approved)]
    [InlineData(ImportBatchStatus.Rejected)]
    [InlineData(ImportBatchStatus.Cancelled)]
    public async Task Handle_BatchAlreadyDecided_ConflictsWithoutChangingDecision(ImportBatchStatus status)
    {
        var fixture = new StudentImportTestFixture(UserRole.Coordinator);
        var targetClass = fixture.AddClass(id: 5);
        var batch = fixture.AddBatch(ownerId: 42, status: status, classId: targetClass.Id);

        await Assert.ThrowsAsync<ConflictException>(() => Handler(fixture).Handle(AcceptFirstRow(batch), CancellationToken.None));

        Assert.Equal(status, batch.Status);
        Assert.Null(batch.ReviewedById);
        Assert.Empty(fixture.Enrollments);
        Assert.Empty(fixture.OutboxJobs);
        fixture.OutboxProcessor.Verify(p => p.Trigger(), Times.Never);
        fixture.VerifyNoSave();
    }

    [Fact]
    public async Task Handle_ExpectedVersionIsStale_ConflictsWithoutEnrolling()
    {
        var fixture = new StudentImportTestFixture(UserRole.Coordinator);
        var targetClass = fixture.AddClass(id: 5);
        var batch = fixture.AddBatch(ownerId: 42, classId: targetClass.Id);

        await Assert.ThrowsAsync<ConflictException>(() => Handler(fixture).Handle(
            AcceptFirstRow(batch, batch.UpdatedAt.AddSeconds(-1)), CancellationToken.None));

        Assert.Equal(ImportBatchStatus.Pending, batch.Status);
        Assert.Empty(fixture.Enrollments);
        fixture.VerifyNoSave();
    }

    [Fact]
    public async Task Handle_DatabaseDetectsConcurrentReview_ReportsConflictAndDoesNotSendEmails()
    {
        var fixture = new StudentImportTestFixture(UserRole.Coordinator);
        var targetClass = fixture.AddClass(id: 5);
        var batch = fixture.AddBatch(ownerId: 42, classId: targetClass.Id);
        var row = Assert.Single(batch.Rows);
        var user = new User { Id = 100, Email = row.Email, FullName = row.FullName, Role = UserRole.Student, Status = UserStatus.Pending };
        fixture.Users.Add(user);
        row.CreatedUserId = user.Id;
        row.CreatedUser = user;
        fixture.Context.Setup(context => context.SaveChangesAsync(It.IsAny<CancellationToken>()))
            .ThrowsAsync(new DbUpdateConcurrencyException("Another reviewer won."));

        await Assert.ThrowsAnyAsync<ConflictException>(() => Handler(fixture).Handle(AcceptFirstRow(batch), CancellationToken.None));

        fixture.OutboxProcessor.Verify(p => p.Trigger(), Times.Never);
    }

    [Fact]
    public async Task Handle_RejectedRowWithUnusedCreatedAccount_RemovesAccountClearsRowLinkAndAuditsCount()
    {
        var fixture = new StudentImportTestFixture(UserRole.Coordinator);
        var targetClass = fixture.AddClass(id: 60);
        var batch = fixture.AddBatch(id: 60, ownerId: 42, classId: targetClass.Id);
        var row = Assert.Single(batch.Rows);
        var user = new User { Id = 160, Email = row.Email, FullName = row.FullName, Role = UserRole.Student, Status = UserStatus.Pending };
        fixture.Users.Add(user);
        row.CreatedUserId = user.Id;
        row.CreatedUser = user;

        await Handler(fixture).Handle(new ReviewImportBatchCommand(batch.Id, batch.UpdatedAt,
            [new ReviewImportBatchRowDecision(row.Id, Accept: false)], "No"), CancellationToken.None);

        Assert.DoesNotContain(user, fixture.Users);
        Assert.Null(row.CreatedUserId);
        Assert.Null(row.CreatedUser);
        Assert.Equal(ImportRowReviewStatus.Rejected, row.ReviewStatus);
        Assert.Equal("Nguyễn Văn An", row.FullName);
        Assert.Equal("student60@example.com", row.Email);
        var details = fixture.AuditScope.Current!.Details!;
        Assert.Contains("1 pending accounts removed", details);
        Assert.DoesNotContain("@", details);
        Assert.DoesNotContain("Nguyễn", details);
    }

    [Fact]
    public async Task Handle_RejectedRowWhoseAccountIsReferencedByAnotherPendingRow_KeepsAccount()
    {
        var fixture = new StudentImportTestFixture(UserRole.Coordinator);
        var targetClass = fixture.AddClass(id: 61);
        var batch = fixture.AddBatch(id: 61, ownerId: 42, classId: targetClass.Id);
        var row = Assert.Single(batch.Rows);
        var user = new User { Id = 161, Email = row.Email, FullName = row.FullName, Role = UserRole.Student, Status = UserStatus.Pending };
        fixture.Users.Add(user);
        row.CreatedUserId = user.Id;
        row.CreatedUser = user;
        var other = fixture.AddBatch(id: 62, ownerId: 42, classId: targetClass.Id);
        var otherRow = Assert.Single(other.Rows);
        otherRow.MatchedUserId = user.Id;
        otherRow.MatchedUser = user;

        await Handler(fixture).Handle(new ReviewImportBatchCommand(batch.Id, batch.UpdatedAt,
            [new ReviewImportBatchRowDecision(row.Id, Accept: false)], "No"), CancellationToken.None);

        Assert.Contains(user, fixture.Users);
        Assert.Equal(user.Id, row.CreatedUserId);
        Assert.Equal(user.Id, otherRow.MatchedUserId);
        Assert.DoesNotContain("pending accounts removed", fixture.AuditScope.Current!.Details);
    }

    [Fact]
    public async Task Handle_RejectedRowWhoseAccountOnlyHasHistoricalRows_RemovesAccountAndClearsAllLinks()
    {
        var fixture = new StudentImportTestFixture(UserRole.Coordinator);
        var targetClass = fixture.AddClass(id: 63);
        var batch = fixture.AddBatch(id: 63, ownerId: 42, classId: targetClass.Id);
        var row = Assert.Single(batch.Rows);
        var user = new User { Id = 163, Email = row.Email, FullName = row.FullName, Role = UserRole.Student, Status = UserStatus.Pending };
        fixture.Users.Add(user);
        row.CreatedUserId = user.Id;
        row.CreatedUser = user;
        var other = fixture.AddBatch(id: 64, ownerId: 42, classId: targetClass.Id, status: ImportBatchStatus.Cancelled);
        var otherRow = Assert.Single(other.Rows);
        otherRow.ReviewStatus = ImportRowReviewStatus.Skipped;
        otherRow.MatchedUserId = user.Id;
        otherRow.MatchedUser = user;

        await Handler(fixture).Handle(new ReviewImportBatchCommand(batch.Id, batch.UpdatedAt,
            [new ReviewImportBatchRowDecision(row.Id, Accept: false)], "No"), CancellationToken.None);

        Assert.DoesNotContain(user, fixture.Users);
        Assert.Null(row.CreatedUserId);
        Assert.Null(otherRow.MatchedUserId);
    }

    [Fact]
    public async Task Handle_RejectedRowWhoseAccountHasEnrollment_KeepsAccount()
    {
        var fixture = new StudentImportTestFixture(UserRole.Coordinator);
        var targetClass = fixture.AddClass(id: 65);
        var batch = fixture.AddBatch(id: 65, ownerId: 42, classId: targetClass.Id);
        var row = Assert.Single(batch.Rows);
        var enrolled = new User { Id = 165, Email = row.Email, FullName = row.FullName, Role = UserRole.Student, Status = UserStatus.Pending };
        fixture.Users.Add(enrolled);
        row.CreatedUserId = enrolled.Id;
        row.CreatedUser = enrolled;
        fixture.Enrollments.Add(new Enrollment { Id = 1, StudentId = enrolled.Id, ClassId = 999, Status = EnrollmentStatus.Dropped });

        await Handler(fixture).Handle(new ReviewImportBatchCommand(batch.Id, batch.UpdatedAt,
            [new ReviewImportBatchRowDecision(row.Id, Accept: false)], "No"), CancellationToken.None);

        Assert.Contains(enrolled, fixture.Users);
        Assert.Equal(enrolled.Id, row.CreatedUserId);
    }

    [Fact]
    public async Task Handle_RejectedRowWhoseAccountHasGoogleId_KeepsAccount()
    {
        var fixture = new StudentImportTestFixture(UserRole.Coordinator);
        var targetClass = fixture.AddClass(id: 66);
        var batch = fixture.AddBatch(id: 66, ownerId: 42, classId: targetClass.Id);
        var row = Assert.Single(batch.Rows);
        var google = new User { Id = 166, Email = row.Email, FullName = row.FullName, Role = UserRole.Student, Status = UserStatus.Pending, GoogleId = "g-1" };
        fixture.Users.Add(google);
        row.CreatedUserId = google.Id;
        row.CreatedUser = google;

        await Handler(fixture).Handle(new ReviewImportBatchCommand(batch.Id, batch.UpdatedAt,
            [new ReviewImportBatchRowDecision(row.Id, Accept: false)], "No"), CancellationToken.None);

        Assert.Contains(google, fixture.Users);
        Assert.Equal(google.Id, row.CreatedUserId);
    }

    [Fact]
    public async Task Handle_RejectedRowMatchedToExistingAccount_LeavesAccountUntouched()
    {
        var fixture = new StudentImportTestFixture(UserRole.Coordinator);
        var targetClass = fixture.AddClass(id: 67);
        var batch = fixture.AddBatch(id: 67, ownerId: 42, classId: targetClass.Id);
        var row = Assert.Single(batch.Rows);
        var existing = new User { Id = 167, Email = row.Email, FullName = row.FullName, Role = UserRole.Student, Status = UserStatus.Pending };
        fixture.Users.Add(existing);
        row.MatchedUserId = existing.Id;
        row.MatchedUser = existing;

        await Handler(fixture).Handle(new ReviewImportBatchCommand(batch.Id, batch.UpdatedAt,
            [new ReviewImportBatchRowDecision(row.Id, Accept: false)], "No"), CancellationToken.None);

        Assert.Contains(existing, fixture.Users);
        Assert.Equal(existing.Id, row.MatchedUserId);
        Assert.Null(row.CreatedUserId);
        Assert.DoesNotContain("pending accounts removed", fixture.AuditScope.Current!.Details);
    }

    [Fact]
    public async Task Handle_AcceptedRow_KeepsAccountAndActivatesIt()
    {
        var fixture = new StudentImportTestFixture(UserRole.Coordinator);
        var targetClass = fixture.AddClass(id: 68);
        var batch = fixture.AddBatch(id: 68, ownerId: 42, classId: targetClass.Id);
        var row = Assert.Single(batch.Rows);
        var user = new User { Id = 168, Email = row.Email, FullName = row.FullName, Role = UserRole.Student, Status = UserStatus.Pending };
        fixture.Users.Add(user);
        row.CreatedUserId = user.Id;
        row.CreatedUser = user;

        await Handler(fixture).Handle(AcceptFirstRow(batch), CancellationToken.None);

        Assert.Contains(user, fixture.Users);
        Assert.Equal(UserStatus.Active, user.Status);
        Assert.Equal(user.Id, row.CreatedUserId);
        Assert.DoesNotContain("pending accounts removed", fixture.AuditScope.Current!.Details);
    }

    private static ReviewImportBatchCommandHandler Handler(StudentImportTestFixture fixture, ILogger<ReviewImportBatchCommandHandler>? logger = null) => new(
        fixture.Context.Object,
        fixture.CurrentUser.Object,
        fixture.Clock.Object,
        fixture.AuditScope,
        fixture.UrlService.Object,
        fixture.OutboxProcessor.Object,
        fixture.Publisher.Object,
        logger ?? Mock.Of<ILogger<ReviewImportBatchCommandHandler>>());
}
