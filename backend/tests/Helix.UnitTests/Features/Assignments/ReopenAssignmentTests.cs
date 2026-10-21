using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Assignments.Commands.ReopenAssignment;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.UnitTests.TestSupport;
using Moq;

namespace Helix.UnitTests.Features.Assignments;

public class ReopenAssignmentTests
{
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
            context.Object, currentUser.Object, clock.Object, Mock.Of<INotificationRealtimeService>());
        var newDeadline = new DateTimeOffset(now.AddDays(2));

        var result = await handler.Handle(
            new ReopenAssignmentCommand(assignment.Id, newDeadline, version), CancellationToken.None);

        Assert.Equal(AssignmentStatus.Published, result.Status);
        Assert.Equal(newDeadline, result.Deadline);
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

        var realtimeMock = new Mock<INotificationRealtimeService>();
        var handler = new ReopenAssignmentCommandHandler(context.Object, currentUser.Object, clock.Object, realtimeMock.Object);
        var newDeadline = new DateTimeOffset(now.AddDays(2));

        var result = await handler.Handle(
            new ReopenAssignmentCommand(assignment.Id, newDeadline, version), CancellationToken.None);

        Assert.Equal(AssignmentStatus.Published, result.Status);
        Assert.Equal(2, notifications.Count);
        Assert.Contains(notifications, n => n.UserId == 101 && n.LinkUrl == "/student/assignments/20" && n.Type == NotificationType.DeadlineReminder);
        Assert.Contains(notifications, n => n.UserId == 102 && n.LinkUrl == "/student/assignments/20" && n.Type == NotificationType.DeadlineReminder);

        realtimeMock.Verify(r => r.PushNotificationsAsync(
            It.Is<IEnumerable<long>>(ids => ids.Contains(101L) && ids.Contains(102L) && !ids.Contains(103L)),
            It.Is<Helix.Application.Features.Notifications.DTOs.NotificationDto>(dto =>
                dto.Type == NotificationType.DeadlineReminder
                && dto.Title == "Bài tập đã được mở lại"
                && dto.LinkUrl == "/student/assignments/20"),
            It.IsAny<CancellationToken>()), Times.Once);
    }
}
