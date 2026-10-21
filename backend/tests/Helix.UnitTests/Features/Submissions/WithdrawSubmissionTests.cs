using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Submissions.Commands.WithdrawSubmission;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.UnitTests.TestSupport;
using Moq;

namespace Helix.UnitTests.Features.Submissions;

public class WithdrawSubmissionTests
{
    private static readonly DateTimeOffset Version = new(2026, 9, 12, 0, 0, 0, TimeSpan.Zero);

    [Fact]
    public async Task Handle_DatabaseFailure_PreservesFailureTypeAndDoesNotDeleteStorage()
    {
        var fixture = CreateFixture(Version.UtcDateTime);
        fixture.Context.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()))
            .ThrowsAsync(new Microsoft.EntityFrameworkCore.DbUpdateException("storage unavailable"));

        await Assert.ThrowsAsync<Microsoft.EntityFrameworkCore.DbUpdateException>(() =>
            fixture.Handler.Handle(new(5, Version), CancellationToken.None));

        fixture.Storage.Verify(s => s.DeleteFileAsync(It.IsAny<string>(), It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Handle_Withdrawal_CommitsCleanupJobWithoutCallingStorage()
    {
        var fixture = CreateFixture(Version.UtcDateTime);
        var cleanup = new List<AssignmentFileDeletion>();
        fixture.Context.SetupGet(c => c.AssignmentFileDeletions).Returns(MockDbSetFactory.Create(cleanup).Object);
        fixture.Context.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(() =>
        {
            Assert.Equal(SubmissionStatus.NotSubmitted, fixture.Submission.Status);
            Assert.Equal("submissions/answer.pdf", Assert.Single(cleanup).StorageKey);
            return 1;
        });

        var result = await fixture.Handler.Handle(new(5, Version), CancellationToken.None);

        Assert.Equal(SubmissionStatus.NotSubmitted, result.Status);
        Assert.Equal("submissions/answer.pdf", Assert.Single(cleanup).StorageKey);
        fixture.Storage.Verify(s => s.DeleteFileAsync(It.IsAny<string>(), It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Handle_BeforeDeadline_RemovesCurrentContentAndQueuesStorageCleanup()
    {
        var fixture = CreateFixture(new DateTime(2026, 9, 12, 0, 0, 0, DateTimeKind.Utc));
        var cleanup = new List<AssignmentFileDeletion>();
        fixture.Context.SetupGet(c => c.AssignmentFileDeletions).Returns(MockDbSetFactory.Create(cleanup).Object);

        var result = await fixture.Handler.Handle(new WithdrawSubmissionCommand(5, Version), CancellationToken.None);

        Assert.Equal(SubmissionStatus.NotSubmitted, result.Status);
        Assert.Null(fixture.Submission.TextResponse);
        Assert.Empty(fixture.Submission.Files);
        Assert.Equal("submissions/answer.pdf", Assert.Single(cleanup).StorageKey);
        fixture.Storage.Verify(service => service.DeleteFileAsync(It.IsAny<string>(), It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Handle_AtDeadline_RejectsRemoval()
    {
        var fixture = CreateFixture(new DateTime(2026, 9, 13, 0, 0, 0, DateTimeKind.Utc));

        var exception = await Record.ExceptionAsync(() => fixture.Handler.Handle(
            new WithdrawSubmissionCommand(5, Version), CancellationToken.None));

        Assert.IsType<ConflictException>(exception);
        Assert.Equal(SubmissionStatus.Submitted, fixture.Submission.Status);
        fixture.Storage.Verify(service => service.DeleteFileAsync(
            It.IsAny<string>(), It.IsAny<CancellationToken>()), Times.Never);
    }

    private static Fixture CreateFixture(DateTime now)
    {
        var student = new User { Id = 3, FullName = "Student", Role = UserRole.Student, Status = UserStatus.Active };
        var assignment = new Assignment
        {
            Id = 1,
            ClassId = 10,
            Title = "Essay",
            Status = AssignmentStatus.Published,
            AllowResubmission = true,
            MaxResubmissionCount = 1,
            Deadline = new DateTimeOffset(2026, 9, 13, 0, 0, 0, TimeSpan.Zero)
        };
        var file = new SubmissionFile { Id = 9, SubmissionId = 5, FileName = "answer.pdf", FileUrl = "submissions/answer.pdf" };
        var submission = new Submission
        {
            Id = 5,
            AssignmentId = assignment.Id,
            Assignment = assignment,
            StudentId = student.Id,
            AttemptNumber = 1,
            TextResponse = "Answer",
            Status = SubmissionStatus.Submitted,
            UpdatedAt = Version,
            Files = new List<SubmissionFile> { file }
        };
        var context = new Mock<IApplicationDbContext>();
        context.SetupGet(item => item.Users).Returns(MockDbSetFactory.Create(new List<User> { student }).Object);
        context.SetupGet(item => item.Submissions).Returns(MockDbSetFactory.Create(new List<Submission> { submission }).Object);
        context.SetupGet(item => item.SubmissionFiles).Returns(MockDbSetFactory.Create(new List<SubmissionFile> { file }).Object);
        context.SetupGet(item => item.Enrollments).Returns(MockDbSetFactory.Create(new List<Enrollment> {
            new() { ClassId = assignment.ClassId, StudentId = student.Id, Status = EnrollmentStatus.Active }
        }).Object);
        context.SetupGet(item => item.AssignmentFileDeletions).Returns(MockDbSetFactory.Create(new List<AssignmentFileDeletion>()).Object);
        context.Setup(c => c.ExecuteSubmissionAsync(It.IsAny<long>(), It.IsAny<long>(),
            It.IsAny<Func<CancellationToken, Task>>(), It.IsAny<CancellationToken>()))
            .Returns((long _, long _, Func<CancellationToken, Task> action, CancellationToken token) => action(token));
        context.Setup(item => item.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);
        var currentUser = new Mock<ICurrentUserService>();
        currentUser.SetupGet(item => item.IsAuthenticated).Returns(true);
        currentUser.SetupGet(item => item.UserId).Returns(student.Id.ToString());
        var clock = new Mock<IDateTimeService>();
        clock.SetupGet(item => item.UtcNow).Returns(now);
        var storage = new Mock<IFileStorageService>();
        storage.Setup(service => service.DeleteFileAsync(It.IsAny<string>(), It.IsAny<CancellationToken>())).ReturnsAsync(true);
        return new Fixture(
            submission,
            storage,
            new WithdrawSubmissionCommandHandler(context.Object, currentUser.Object, clock.Object), context);
    }

    private sealed record Fixture(
        Submission Submission,
        Mock<IFileStorageService> Storage,
        WithdrawSubmissionCommandHandler Handler,
        Mock<IApplicationDbContext> Context);

    [Theory]
    [InlineData(false, 1, 1, AssignmentStatus.Published)]
    [InlineData(true, 0, 1, AssignmentStatus.Published)]
    [InlineData(true, 1, 2, AssignmentStatus.Published)]
    [InlineData(true, 1, 1, AssignmentStatus.Closed)]
    [InlineData(true, 1, 1, AssignmentStatus.Draft)]
    public async Task Handle_FileWithoutReplacementOpportunity_PreservesAnswerAndFile(
        bool allowed, short limit, short attempt, AssignmentStatus status)
    {
        var f = CreateFixture(Version.UtcDateTime);
        f.Submission.Assignment.AllowResubmission = allowed;
        f.Submission.Assignment.MaxResubmissionCount = limit;
        f.Submission.Assignment.Status = status;
        f.Submission.AttemptNumber = attempt;

        await Assert.ThrowsAsync<ConflictException>(() => f.Handler.Handle(new(5, Version), CancellationToken.None));

        Assert.Equal("Answer", f.Submission.TextResponse);
        Assert.Single(f.Submission.Files);
        Assert.Equal(SubmissionStatus.Submitted, f.Submission.Status);
        f.Context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
        f.Context.VerifyGet(c => c.AssignmentFileDeletions, Times.Never);
    }

    [Theory]
    [InlineData(EnrollmentStatus.Dropped)]
    [InlineData(EnrollmentStatus.Transferred)]
    public async Task Handle_FileWithoutActiveEnrollment_PreservesSubmittedWork(EnrollmentStatus status)
    {
        var f = CreateFixture(Version.UtcDateTime);
        f.Context.SetupGet(c => c.Enrollments).Returns(MockDbSetFactory.Create(new List<Enrollment> {
            new() { ClassId = 10, StudentId = 3, Status = status }
        }).Object);

        await Assert.ThrowsAsync<ForbiddenAccessException>(() => f.Handler.Handle(new(5, Version), CancellationToken.None));

        Assert.Equal("Answer", f.Submission.TextResponse);
        Assert.Single(f.Submission.Files);
        f.Context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task Handle_PolicyChangesWhileWaitingForLock_RechecksBeforeClearingContent(bool deadlinePassed)
    {
        var f = CreateFixture(Version.UtcDateTime);
        f.Context.Setup(c => c.ExecuteSubmissionAsync(1, 3,
            It.IsAny<Func<CancellationToken, Task>>(), It.IsAny<CancellationToken>()))
            .Returns((long _, long _, Func<CancellationToken, Task> action, CancellationToken token) =>
            {
                if (deadlinePassed) f.Submission.Assignment.Deadline = Version;
                else f.Submission.Assignment.Status = AssignmentStatus.Closed;
                return action(token);
            });

        await Assert.ThrowsAsync<ConflictException>(() => f.Handler.Handle(new(5, Version), CancellationToken.None));

        Assert.Equal("Answer", f.Submission.TextResponse);
        Assert.Single(f.Submission.Files);
        f.Context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Handle_StaleVersion_PreservesSubmittedWork()
    {
        var f = CreateFixture(Version.UtcDateTime);
        await Assert.ThrowsAsync<ConflictException>(() => f.Handler.Handle(new(5, Version.AddSeconds(-1)), CancellationToken.None));
        Assert.Equal("Answer", f.Submission.TextResponse);
        Assert.Single(f.Submission.Files);
        f.Context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Theory]
    [InlineData(SubmissionStatus.Graded)]
    [InlineData(SubmissionStatus.Returned)]
    [InlineData(SubmissionStatus.NotSubmitted)]
    public async Task Handle_NonWithdrawableStatus_PreservesContent(SubmissionStatus status)
    {
        var f = CreateFixture(Version.UtcDateTime);
        f.Submission.Status = status;

        await Assert.ThrowsAsync<ConflictException>(() => f.Handler.Handle(new(5, Version), default));

        Assert.Equal("Answer", f.Submission.TextResponse);
        Assert.Single(f.Submission.Files);
        f.Context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Handle_AnotherStudentsSubmission_RejectsBeforeTakingPolicyLocks()
    {
        var f = CreateFixture(Version.UtcDateTime);
        f.Submission.StudentId = 99;

        await Assert.ThrowsAsync<ForbiddenAccessException>(() => f.Handler.Handle(new(5, Version), default));

        Assert.Equal("Answer", f.Submission.TextResponse);
        f.Context.Verify(c => c.ExecuteSubmissionAsync(It.IsAny<long>(), It.IsAny<long>(),
            It.IsAny<Func<CancellationToken, Task>>(), It.IsAny<CancellationToken>()), Times.Never);
        f.Context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Handle_MissingSubmission_ThrowsNotFoundWithoutChanges()
    {
        var f = CreateFixture(Version.UtcDateTime);

        await Assert.ThrowsAsync<NotFoundException>(() => f.Handler.Handle(new(999, Version), default));

        f.Context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Handle_NewerAttemptExists_PreservesOlderSubmission()
    {
        var f = CreateFixture(Version.UtcDateTime);
        f.Context.Object.Submissions.Add(new() { AssignmentId = 1, StudentId = 3, AttemptNumber = 2 });

        await Assert.ThrowsAsync<ConflictException>(() => f.Handler.Handle(new(5, Version), default));

        Assert.Equal("Answer", f.Submission.TextResponse);
        Assert.Single(f.Submission.Files);
        f.Context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task Handle_InteractiveWithdrawal_RestoresLatestAnswersAndClearsOldScoreAtomically(bool existingDraft)
    {
        var f = Interactive();
        var drafts = new List<ExerciseResponseDraft>();
        if (existingDraft) drafts.Add(new() { AssignmentId = 1, StudentId = 3, AnswersJson = "[]", UpdatedAt = Version });
        f.Context.SetupGet(c => c.ExerciseResponseDrafts).Returns(MockDbSetFactory.Create(drafts).Object);
        var answers = f.Submission.ExerciseAnswersJson;
        await f.Handler.Handle(new(5, Version), CancellationToken.None);
        Assert.Equal(answers, Assert.Single(drafts).AnswersJson);
        Assert.Null(f.Submission.ExerciseAnswersJson);
        Assert.Null(f.Submission.ExerciseSuggestedScore);
        Assert.Equal(SubmissionStatus.NotSubmitted, f.Submission.Status);
        f.Context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    [Theory]
    [InlineData(false, 1, AssignmentStatus.Published)]
    [InlineData(true, 0, AssignmentStatus.Published)]
    [InlineData(true, 1, AssignmentStatus.Closed)]
    public async Task Handle_InteractiveWithoutReplacementOpportunity_KeepsSubmittedWork(bool allowed, short count, AssignmentStatus status)
    {
        var f = Interactive();
        f.Submission.Assignment.AllowResubmission = allowed;
        f.Submission.Assignment.MaxResubmissionCount = count;
        f.Submission.Assignment.Status = status;
        await Assert.ThrowsAsync<ConflictException>(() => f.Handler.Handle(new(5, Version), CancellationToken.None));
        Assert.NotNull(f.Submission.ExerciseAnswersJson);
        Assert.Equal(10, f.Submission.ExerciseSuggestedScore);
        f.Context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Handle_InteractiveInactiveEnrollment_Rejects()
    {
        var f = Interactive();
        f.Context.SetupGet(c => c.Enrollments).Returns(MockDbSetFactory.Create(new List<Enrollment>()).Object);
        await Assert.ThrowsAsync<ForbiddenAccessException>(() => f.Handler.Handle(new(5, Version), CancellationToken.None));
        Assert.NotNull(f.Submission.ExerciseAnswersJson);
    }

    [Fact]
    public async Task Handle_InteractiveConcurrentSave_ReturnsConflictWithoutStorageDeletion()
    {
        var f = Interactive();
        f.Context.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ThrowsAsync(new Microsoft.EntityFrameworkCore.DbUpdateConcurrencyException());
        await Assert.ThrowsAsync<ConflictException>(() => f.Handler.Handle(new(5, Version), CancellationToken.None));
        f.Storage.Verify(s => s.DeleteFileAsync(It.IsAny<string>(), It.IsAny<CancellationToken>()), Times.Never);
    }

    private static Fixture Interactive()
    {
        var f = CreateFixture(Version.UtcDateTime);
        f.Submission.ExerciseAnswersJson = "[{\"questionId\":\"q1\",\"value\":\"A\"}]";
        f.Submission.ExerciseSuggestedScore = 10;
        f.Submission.Assignment.Status = AssignmentStatus.Published;
        f.Submission.Assignment.AllowResubmission = true;
        f.Submission.Assignment.MaxResubmissionCount = 1;
        f.Context.SetupGet(c => c.ExerciseResponseDrafts).Returns(MockDbSetFactory.Create(new List<ExerciseResponseDraft>()).Object);
        f.Context.SetupGet(c => c.Enrollments).Returns(MockDbSetFactory.Create(new List<Enrollment> {
            new() { ClassId = f.Submission.Assignment.ClassId, StudentId = 3, Status = EnrollmentStatus.Active }
        }).Object);
        return f;
    }
}
