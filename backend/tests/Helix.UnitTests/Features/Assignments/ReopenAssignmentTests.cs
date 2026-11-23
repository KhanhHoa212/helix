using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Assignments.Commands.ReopenAssignment;
using Helix.Application.Common.Exceptions;
using Helix.Application.Features.Exercises;
using Helix.Application.Features.Exercises.DTOs;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.UnitTests.TestSupport;
using Moq;

namespace Helix.UnitTests.Features.Assignments;

public class ReopenAssignmentTests
{
    [Theory]
    [InlineData("review", false)]
    [InlineData("review", true)]
    [InlineData("approved", false)]
    [InlineData("failed", false)]
    public async Task Handle_UnapprovedExercise_KeepsClosedWithoutNotifications(string status, bool approved)
    {
        var f = InteractiveFixture();
        f.Assignment.Exercise!.Status = status;
        f.Assignment.Exercise.ApprovedAt = approved ? f.Version : null;

        await Assert.ThrowsAsync<ConflictException>(() => f.Handler.Handle(new(20, f.Version.AddDays(2), f.Version), default));

        Assert.Equal(AssignmentStatus.Closed, f.Assignment.Status);
        f.Context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
        f.Context.VerifyGet(c => c.Notifications, Times.Never);
    }

    [Fact]
    public async Task Handle_ApprovedButInvalidExercise_RejectsWithoutReopening()
    {
        var f = InteractiveFixture();
        f.Assignment.Exercise!.DraftJson = ExerciseJson.Write(new ExerciseDraftDto([], [], ""));

        await Assert.ThrowsAsync<ConflictException>(() => f.Handler.Handle(new(20, f.Version.AddDays(2), f.Version), default));

        Assert.Equal(AssignmentStatus.Closed, f.Assignment.Status);
        f.Context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Handle_ApprovedExercise_PreservesQuizTypeSlotAndContent()
    {
        var f = InteractiveFixture();
        var draft = f.Assignment.Exercise!.DraftJson;

        var result = await f.Handler.Handle(new(20, f.Version.AddDays(2), f.Version), default);

        Assert.True(result.HasInteractiveExercise);
        Assert.Equal(AssignmentStatus.Published, result.Status);
        Assert.Equal(7, result.SessionId);
        Assert.Equal("Lesson 7", result.SessionTitle);
        Assert.Equal(draft, f.Assignment.Exercise.DraftJson);
        Assert.Equal(f.Version, f.Assignment.Exercise.ApprovedAt);
    }

    private static (ReopenAssignmentCommandHandler Handler, Assignment Assignment,
        Mock<IApplicationDbContext> Context, DateTimeOffset Version) InteractiveFixture()
    {
        var version = new DateTimeOffset(2026, 10, 20, 0, 0, 0, TimeSpan.Zero);
        var mentor = new User { Id = 2, Role = UserRole.Mentor, Status = UserStatus.Active };
        var assignment = new Assignment {
            Id = 20, ClassId = 10, Class = new() { MentorId = 2, Name = "Class A" },
            SkillArea = new() { Name = "Grammar" }, Title = "Quiz", MaxScore = 10,
            Status = AssignmentStatus.Closed, Deadline = version.AddDays(1), UpdatedAt = version,
            SessionId = 7, Session = new() { Id = 7, ClassId = 10, Title = "Lesson 7" },
            Exercise = new() { Status = "approved", ApprovedAt = version,
                PagesJson = ExerciseJson.Write(new[] { new ExtractedExercisePage(1, "", "manual", [], "") }),
                DraftJson = ExerciseJson.Write(new ExerciseDraftDto([
                    new("q1", "SingleChoice", "Choose one.", "", [new("A", "Cat"), new("B", "Dog")], ["A"], 10, 1, true, null, null)
                ], [1], "Reviewed.")) }
        };
        var context = new Mock<IApplicationDbContext>();
        context.SetupGet(c => c.Sessions).Returns(MockDbSetFactory.Create(new List<Session> { new() { Id = 7, Status = SessionStatus.Upcoming } }).Object);
        context.SetupGet(c => c.Users).Returns(MockDbSetFactory.Create(new List<User> { mentor }).Object);
        context.SetupGet(c => c.Assignments).Returns(MockDbSetFactory.Create(new List<Assignment> { assignment }).Object);
        context.SetupGet(c => c.Enrollments).Returns(MockDbSetFactory.Create(new List<Enrollment>()).Object);
        context.SetupGet(c => c.Notifications).Returns(MockDbSetFactory.Create(new List<Notification>()).Object);
        context.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);
        var current = new Mock<ICurrentUserService>();
        current.SetupGet(c => c.IsAuthenticated).Returns(true);
        current.SetupGet(c => c.UserId).Returns("2");
        var clock = new Mock<IDateTimeService>(); clock.SetupGet(c => c.UtcNow).Returns(version.UtcDateTime);
        return (new(context.Object, current.Object, clock.Object, Mock.Of<IAppNotificationPublisher>()), assignment, context, version);
    }

    [Fact]
    public async Task Handle_ClosedBeforeOldDeadline_ReopensWithNewFutureDeadline()
    {
        var now = new DateTime(2026, 9, 13, 0, 0, 0, DateTimeKind.Utc);
        var version = new DateTimeOffset(2026, 9, 12, 0, 0, 0, TimeSpan.Zero);
        var mentor = new User { Id = 2, Role = UserRole.Mentor, Status = UserStatus.Active };
        var classEntity = new Class { Id = 10, Name = "Class A", MentorId = mentor.Id };
        var skill = new SkillArea { Id = 1, Name = "Writing" };
        var assignment = new Assignment
        {
            Id = 20,
            ClassId = classEntity.Id,
            Class = classEntity,
            SkillAreaId = skill.Id,
            SkillArea = skill,
            Title = "Essay",
            Deadline = new DateTimeOffset(now.AddDays(1)),
            MaxScore = 100,
            Status = AssignmentStatus.Closed,
            UpdatedAt = version
        };
        var enrollments = new List<Enrollment>();
        var notifications = new List<Notification>();
        var context = new Mock<IApplicationDbContext>();
        context.SetupGet(c => c.Sessions).Returns(MockDbSetFactory.Create(new List<Session> { new() { Id = 7, Status = SessionStatus.Upcoming } }).Object);
        context.SetupGet(item => item.Users).Returns(MockDbSetFactory.Create(new List<User> { mentor }).Object);
        context.SetupGet(item => item.Assignments).Returns(MockDbSetFactory.Create(new List<Assignment> { assignment }).Object);
        context.SetupGet(item => item.Enrollments).Returns(MockDbSetFactory.Create(enrollments).Object);
        context.SetupGet(item => item.Notifications).Returns(MockDbSetFactory.Create(notifications).Object);
        context.Setup(item => item.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);
        var currentUser = new Mock<ICurrentUserService>();
        currentUser.SetupGet(item => item.IsAuthenticated).Returns(true);
        currentUser.SetupGet(item => item.UserId).Returns(mentor.Id.ToString());
        var clock = new Mock<IDateTimeService>();
        clock.SetupGet(item => item.UtcNow).Returns(now);
        var handler = new ReopenAssignmentCommandHandler(
            context.Object, currentUser.Object, clock.Object, Mock.Of<IAppNotificationPublisher>());
        var newDeadline = new DateTimeOffset(now.AddDays(2));

        var result = await handler.Handle(
            new ReopenAssignmentCommand(assignment.Id, newDeadline, version), CancellationToken.None);

        Assert.Equal(AssignmentStatus.Published, result.Status);
        Assert.Equal(newDeadline, result.Deadline);
        Assert.False(result.HasInteractiveExercise);
        context.Verify(item => item.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task Handle_Reopen_CreatesDeadlineReminderNotificationsAndPushesRealtimeAlertsToActiveStudents()
    {
        var now = new DateTime(2026, 9, 13, 0, 0, 0, DateTimeKind.Utc);
        var version = new DateTimeOffset(2026, 9, 12, 0, 0, 0, TimeSpan.Zero);
        var mentor = new User { Id = 2, Role = UserRole.Mentor, Status = UserStatus.Active };
        var classEntity = new Class { Id = 10, Name = "Class A", MentorId = mentor.Id };
        var skill = new SkillArea { Id = 1, Name = "Writing" };
        var assignment = new Assignment
        {
            Id = 20,
            ClassId = classEntity.Id,
            Class = classEntity,
            SkillAreaId = skill.Id,
            SkillArea = skill,
            Title = "Essay",
            Deadline = new DateTimeOffset(now.AddDays(1)),
            MaxScore = 100,
            Status = AssignmentStatus.Closed,
            UpdatedAt = version
        };

        var student1Enrollment = new Enrollment { Id = 1, ClassId = 10, StudentId = 101, Status = EnrollmentStatus.Active };
        var student2Enrollment = new Enrollment { Id = 2, ClassId = 10, StudentId = 102, Status = EnrollmentStatus.Active };
        var droppedEnrollment = new Enrollment { Id = 3, ClassId = 10, StudentId = 103, Status = EnrollmentStatus.Dropped };

        var enrollments = new List<Enrollment> { student1Enrollment, student2Enrollment, droppedEnrollment };
        var notifications = new List<Notification>();
        var context = new Mock<IApplicationDbContext>();
        context.SetupGet(c => c.Sessions).Returns(MockDbSetFactory.Create(new List<Session> { new() { Id = 7, Status = SessionStatus.Upcoming } }).Object);
        context.SetupGet(item => item.Users).Returns(MockDbSetFactory.Create(new List<User> { mentor }).Object);
        context.SetupGet(item => item.Assignments).Returns(MockDbSetFactory.Create(new List<Assignment> { assignment }).Object);
        context.SetupGet(item => item.Enrollments).Returns(MockDbSetFactory.Create(enrollments).Object);
        context.SetupGet(item => item.Notifications).Returns(MockDbSetFactory.Create(notifications).Object);
        long nextNotificationId = 1;
        context.Setup(item => item.SaveChangesAsync(It.IsAny<CancellationToken>()))
            .Callback(() =>
            {
                foreach (var n in notifications.Where(x => x.Id == 0))
                {
                    n.Id = nextNotificationId++;
                }
            })
            .ReturnsAsync(1);

        var currentUser = new Mock<ICurrentUserService>();
        currentUser.SetupGet(item => item.IsAuthenticated).Returns(true);
        currentUser.SetupGet(item => item.UserId).Returns(mentor.Id.ToString());

        var clock = new Mock<IDateTimeService>();
        clock.SetupGet(item => item.UtcNow).Returns(now);

        var realtimeMock = new Mock<INotificationRealtimeService>();
        var publisher = new Helix.Application.Common.Notifications.AppNotificationPublisher(
            context.Object, clock.Object, Microsoft.Extensions.Logging.Abstractions.NullLogger<Helix.Application.Common.Notifications.AppNotificationPublisher>.Instance, realtimeMock.Object);
        var handler = new ReopenAssignmentCommandHandler(context.Object, currentUser.Object, clock.Object, publisher);
        var newDeadline = new DateTimeOffset(now.AddDays(2));

        var result = await handler.Handle(
            new ReopenAssignmentCommand(assignment.Id, newDeadline, version), CancellationToken.None);

        Assert.Equal(AssignmentStatus.Published, result.Status);
        Assert.Equal(2, notifications.Count);
        Assert.Contains(notifications, n => n.UserId == 101 && n.LinkUrl == "/student/assignments/20" && n.Type == NotificationType.DeadlineReminder);
        Assert.Contains(notifications, n => n.UserId == 102 && n.LinkUrl == "/student/assignments/20" && n.Type == NotificationType.DeadlineReminder);

        realtimeMock.Verify(r => r.PushNotificationAsync(
            101L,
            It.Is<Helix.Application.Features.Notifications.DTOs.NotificationDto>(dto =>
                dto.Id > 0
                && dto.Type == NotificationType.DeadlineReminder
                && dto.Title == "Bài tập đã được mở lại"
                && dto.LinkUrl == "/student/assignments/20"),
            It.IsAny<CancellationToken>()), Times.Once);

        realtimeMock.Verify(r => r.PushNotificationAsync(
            102L,
            It.Is<Helix.Application.Features.Notifications.DTOs.NotificationDto>(dto =>
                dto.Id > 0
                && dto.Type == NotificationType.DeadlineReminder
                && dto.Title == "Bài tập đã được mở lại"
                && dto.LinkUrl == "/student/assignments/20"),
            It.IsAny<CancellationToken>()), Times.Once);
    }
}
