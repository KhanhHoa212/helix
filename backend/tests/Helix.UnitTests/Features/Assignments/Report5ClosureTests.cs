using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Assignments.Commands.ChangeAssignmentStatus;
using Helix.Application.Features.Submissions.Commands.CreateSubmission;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.UnitTests.TestSupport;
using MediatR;
using Moq;

namespace Helix.UnitTests.Features.Assignments;

public class Report5ClosureTests
{
    private static readonly DateTimeOffset Version = new(2026, 9, 12, 0, 0, 0, TimeSpan.Zero);

    [Theory]
    [InlineData(AssignmentStatus.Published)]
    [InlineData(AssignmentStatus.PastDue)]
    public async Task Close_EligibleAssignment_PreservesSubmittedWorkAndGrade(AssignmentStatus status)
    {
        var f = CreateFixture(status);
        var result = await f.Handler.Handle(new(20, AssignmentStatus.Closed, Version), default);

        Assert.Equal(AssignmentStatus.Closed, result.Status);
        Assert.Equal(AssignmentStatus.Closed, f.Assignment.Status);
        Assert.Equal("Original answer", f.Submission.TextResponse);
        Assert.Equal(SubmissionStatus.Returned, f.Submission.Status);
        Assert.Same(f.Submission, Assert.Single(f.Assignment.Submissions));
        Assert.Equal(8m, Assert.Single(f.Submission.Grades).Score);
        Assert.Equal("private/reference.pdf", Assert.Single(f.Assignment.Attachments).FileUrl);
        f.Context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task Close_Draft_RejectsWithoutSaving()
    {
        var f = CreateFixture(AssignmentStatus.Draft);
        await Assert.ThrowsAsync<ConflictException>(() => f.Handler.Handle(new(20, AssignmentStatus.Closed, Version), default));
        Assert.Equal(AssignmentStatus.Draft, f.Assignment.Status);
        f.Context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Close_UnassignedMentor_RejectsWithoutMutatingHistory()
    {
        var f = CreateFixture(AssignmentStatus.Published, actorId: 9);
        await Assert.ThrowsAsync<ForbiddenAccessException>(() => f.Handler.Handle(new(20, AssignmentStatus.Closed, Version), default));
        Assert.Equal(AssignmentStatus.Published, f.Assignment.Status);
        Assert.Equal("Original answer", f.Submission.TextResponse);
        Assert.Equal(8m, Assert.Single(f.Submission.Grades).Score);
        f.Context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Close_StaleVersion_PreservesNewerDeadlineAndHistory()
    {
        var f = CreateFixture(AssignmentStatus.Published);
        f.Assignment.Deadline = Version.AddDays(5);
        await Assert.ThrowsAsync<ConflictException>(() => f.Handler.Handle(new(20, AssignmentStatus.Closed, Version.AddSeconds(-1)), default));
        Assert.Equal(AssignmentStatus.Published, f.Assignment.Status);
        Assert.Equal(Version.AddDays(5), f.Assignment.Deadline);
        Assert.Equal(Version, f.Assignment.UpdatedAt);
        Assert.Equal(8m, Assert.Single(f.Submission.Grades).Score);
        f.Context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Submit_AfterClosure_RejectsBeforeUploadAndPreservesPriorAttempt()
    {
        var f = CreateFixture(AssignmentStatus.Closed, actorId: 3, role: UserRole.Student);
        var storage = new Mock<IFileStorageService>();
        var handler = new CreateSubmissionCommandHandler(f.Context.Object, f.User.Object, f.Clock.Object,
            storage.Object, Mock.Of<IAppNotificationPublisher>());

        await Assert.ThrowsAsync<ConflictException>(() => handler.Handle(new(20, "New answer", [], Guid.NewGuid()), default));
        Assert.Same(f.Submission, Assert.Single(f.Context.Object.Submissions));
        Assert.Equal("Original answer", f.Submission.TextResponse);
        Assert.Equal(SubmissionStatus.Returned, f.Submission.Status);
        Assert.Equal(8m, Assert.Single(f.Submission.Grades).Score);
        f.Context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
        storage.Verify(s => s.UploadFileAsync(It.IsAny<Stream>(), It.IsAny<string>(), It.IsAny<string>(), It.IsAny<CancellationToken>()), Times.Never);
    }

    private static Fixture CreateFixture(AssignmentStatus status, long actorId = 2, UserRole role = UserRole.Mentor)
    {
        var actor = new User { Id = actorId, Role = role, Status = UserStatus.Active };
        var classroom = new Class { Id = 10, Name = "Class A", MentorId = 2, Status = ClassStatus.InProgress };
        var assignment = new Assignment { Id = 20, ClassId = 10, Class = classroom,
            Title = "Reading practice", SkillAreaId = 1, SkillArea = new SkillArea { Id = 1, Name = "Reading" },
            Status = status, Deadline = Version.AddDays(2), MaxScore = 10, UpdatedAt = Version,
            AllowResubmission = true, MaxResubmissionCount = 2 };
        var submission = new Submission { Id = 30, AssignmentId = 20, Assignment = assignment,
            StudentId = 3, TextResponse = "Original answer", Status = SubmissionStatus.Returned };
        submission.Grades.Add(new Grade { Id = 40, SubmissionId = 30, Score = 8, IsCurrent = true, Feedback = "Reviewed" });
        assignment.Submissions.Add(submission);
        assignment.Attachments.Add(new AssignmentAttachment { Id = 50, AssignmentId = 20,
            FileName = "reference.pdf", FileUrl = "private/reference.pdf" });
        var context = new Mock<IApplicationDbContext>();
        context.SetupGet(c => c.Users).Returns(MockDbSetFactory.Create<User>([actor]).Object);
        context.SetupGet(c => c.Assignments).Returns(MockDbSetFactory.Create<Assignment>([assignment]).Object);
        context.SetupGet(c => c.Submissions).Returns(MockDbSetFactory.Create<Submission>([submission]).Object);
        context.SetupGet(c => c.Enrollments).Returns(MockDbSetFactory.Create<Enrollment>([
            new() { ClassId = 10, StudentId = 3, Status = EnrollmentStatus.Active }]).Object);
        context.Setup(c => c.ExecuteSubmissionAsync(It.IsAny<long>(), It.IsAny<long>(), It.IsAny<Func<CancellationToken, Task>>(), It.IsAny<CancellationToken>()))
            .Returns((long _, long _, Func<CancellationToken, Task> operation, CancellationToken token) => operation(token));
        context.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);
        var user = new Mock<ICurrentUserService>();
        user.SetupGet(u => u.IsAuthenticated).Returns(true);
        user.SetupGet(u => u.UserId).Returns(actorId.ToString());
        var clock = new Mock<IDateTimeService>();
        clock.SetupGet(c => c.UtcNow).Returns(Version.UtcDateTime);
        return new(context, user, clock, assignment, submission, new(context.Object, user.Object,
            clock.Object, Mock.Of<IMediator>(), Mock.Of<IAppNotificationPublisher>(), Mock.Of<IFileStorageService>()));
    }

    private sealed record Fixture(Mock<IApplicationDbContext> Context, Mock<ICurrentUserService> User,
        Mock<IDateTimeService> Clock, Assignment Assignment, Submission Submission, ChangeAssignmentStatusCommandHandler Handler);
}
