using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Grades.Comments;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.UnitTests.TestSupport;
using Moq;

namespace Helix.UnitTests.Features.Grades;

public class SubmissionCommentsTests
{
    [Theory]
    [InlineData(UserRole.Student, 3, 2, NotificationType.SubmissionReceived)]
    [InlineData(UserRole.Mentor, 2, 3, NotificationType.GradeReturned)]
    public async Task Post_OwnerOrAssignedMentor_AppendsTrimmedCommentAndNotifiesCounterpart(UserRole role, long actor, long recipient, NotificationType expectedType)
    {
        var f = new Fixture(role, actor);
        var result = await f.Post().Handle(new(10, "  Please explain this result.  "), default);
        Assert.Equal("Please explain this result.", result.Text);
        Assert.Equal(actor, Assert.Single(f.Comments).UserId);
        Assert.Equal(SubmissionStatus.Returned, f.Submission.Status);
        f.Publisher.Verify(p => p.Enqueue(recipient, expectedType, It.IsAny<string>(), "Lesson", It.IsAny<string>()), Times.Once);
        f.Publisher.Verify(p => p.DispatchQueuedRealtimeAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    [Theory]
    [InlineData(UserRole.Student, 99)]
    [InlineData(UserRole.Mentor, 99)]
    [InlineData(UserRole.Coordinator, 2)]
    public async Task Discussion_OutOfScope_CannotReadOrPost(UserRole role, long actor)
    {
        var f = new Fixture(role, actor);
        await Assert.ThrowsAsync<ForbiddenAccessException>(() => f.Post().Handle(new(10, "Question"), default));
        await Assert.ThrowsAsync<ForbiddenAccessException>(() => new GetSubmissionCommentsQueryHandler(f.Db.Object, f.User).Handle(new(10), default));
        Assert.Empty(f.Comments);
    }

    [Fact]
    public async Task Discussion_UnreturnedGrade_DoesNotExposeOrAcceptComments()
    {
        var f = new Fixture(UserRole.Student, 3);
        f.Submission.Status = SubmissionStatus.Graded;
        await Assert.ThrowsAsync<ConflictException>(() => f.Post().Handle(new(10, "Question"), default));
        Assert.Empty(f.Comments);
    }

    [Fact]
    public async Task Post_DatabaseFailure_DoesNotDispatchRealtime()
    {
        var f = new Fixture(UserRole.Student, 3);
        f.Db.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ThrowsAsync(new IOException());
        await Assert.ThrowsAsync<IOException>(() => f.Post().Handle(new(10, "Question"), default));
        f.Publisher.Verify(p => p.DispatchQueuedRealtimeAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    private sealed class Fixture
    {
        public Mock<IApplicationDbContext> Db { get; } = new();
        public Mock<IAppNotificationPublisher> Publisher { get; } = new();
        public List<GradeComment> Comments { get; } = [];
        public Submission Submission { get; } = new()
        {
            Id = 10,
            StudentId = 3,
            AssignmentId = 20,
            Status = SubmissionStatus.Returned,
            Assignment = new() { Id = 20, ClassId = 30, Title = "Lesson", Class = new() { Id = 30, MentorId = 2 } }
        };
        public ICurrentUserService User { get; }
        public Fixture(UserRole role, long id)
        {
            User = Mock.Of<ICurrentUserService>(u => u.IsAuthenticated == true && u.UserId == id.ToString());
            Db.SetupGet(c => c.Users).Returns(MockDbSetFactory.Create(new List<User> { new() { Id = id, FullName = "Reviewer", Role = role, Status = UserStatus.Active } }).Object);
            Db.SetupGet(c => c.Submissions).Returns(MockDbSetFactory.Create(new List<Submission> { Submission }).Object);
            Db.SetupGet(c => c.GradeComments).Returns(MockDbSetFactory.Create(Comments).Object);
            Db.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);
        }
        public PostSubmissionCommentCommandHandler Post() => new(Db.Object, User,
            Mock.Of<IDateTimeService>(c => c.UtcNow == new DateTime(2026, 11, 2, 1, 0, 0, DateTimeKind.Utc)), Publisher.Object);
    }
}
