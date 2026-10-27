using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Assignments.Commands.ChangeAssignmentStatus;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.UnitTests.TestSupport;
using MediatR;
using Moq;

namespace Helix.UnitTests.Features.Assignments;

public class ChangeAssignmentStatusTests
{
    [Fact]
    public void Validator_RevertToDraft_IsAnAllowedAction()
    {
        var validator = new ChangeAssignmentStatusCommandValidator();
        Assert.True(validator.Validate(new ChangeAssignmentStatusCommand(20, AssignmentStatus.Draft, DateTimeOffset.UtcNow)).IsValid);
        Assert.False(validator.Validate(new ChangeAssignmentStatusCommand(20, AssignmentStatus.PastDue, DateTimeOffset.UtcNow)).IsValid);
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task Handle_RevertToDraft_ChecksSubmissionsInsideRevisionLock(bool submitted)
    {
        var version = DateTimeOffset.UtcNow;
        var mentor = new User { Id = 2, Role = UserRole.Mentor, Status = UserStatus.Active };
        var assignment = new Assignment { Id = 20, Class = new Class { MentorId = 2, Name = "Class" },
            SkillArea = new SkillArea { Name = "Grammar" }, Title = "Quiz", MaxScore = 10,
            Deadline = version.AddDays(1), UpdatedAt = version, Status = AssignmentStatus.Published };
        var context = new Mock<IApplicationDbContext>();
        context.SetupGet(c => c.Users).Returns(MockDbSetFactory.Create(new List<User> { mentor }).Object);
        context.SetupGet(c => c.Assignments).Returns(MockDbSetFactory.Create(new List<Assignment> { assignment }).Object);
        var insideLock = false;
        context.SetupGet(c => c.Submissions).Returns(() => {
            Assert.True(insideLock);
            return MockDbSetFactory.Create(submitted ? new List<Submission> { new() { AssignmentId = 20 } } : []).Object;
        });
        context.Setup(c => c.ExecuteAssignmentRevisionAsync(20, It.IsAny<Func<CancellationToken, Task>>(), It.IsAny<CancellationToken>()))
            .Returns(async (long _, Func<CancellationToken, Task> operation, CancellationToken token) => {
                insideLock = true;
                try { await operation(token); } finally { insideLock = false; }
            });
        var user = new Mock<ICurrentUserService>();
        user.SetupGet(u => u.IsAuthenticated).Returns(true);
        user.SetupGet(u => u.UserId).Returns("2");
        var clock = new Mock<IDateTimeService>(); clock.SetupGet(c => c.UtcNow).Returns(version.UtcDateTime);
        var handler = new ChangeAssignmentStatusCommandHandler(context.Object, user.Object, clock.Object,
            Mock.Of<IMediator>(), Mock.Of<IAppNotificationPublisher>(), Mock.Of<IFileStorageService>());
        if (submitted) {
            await Assert.ThrowsAsync<ConflictException>(() => handler.Handle(new(20, AssignmentStatus.Draft, version), CancellationToken.None));
            Assert.Equal(AssignmentStatus.Published, assignment.Status);
            context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
        } else {
            var result = await handler.Handle(new(20, AssignmentStatus.Draft, version), CancellationToken.None);
            Assert.Equal(AssignmentStatus.Draft, result.Status);
            context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
        }
        context.Verify(c => c.ExecuteAssignmentRevisionAsync(20, It.IsAny<Func<CancellationToken, Task>>(), It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task Handle_PublishWithExpiredDeadline_ThrowsConflictWithoutSaving()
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
            Deadline = new DateTimeOffset(now),
            MaxScore = 100,
            Status = AssignmentStatus.Draft,
            UpdatedAt = version
        };
        var context = new Mock<IApplicationDbContext>();
        context.SetupGet(item => item.Users).Returns(MockDbSetFactory.Create(new List<User> { mentor }).Object);
        context.SetupGet(item => item.Assignments).Returns(MockDbSetFactory.Create(new List<Assignment> { assignment }).Object);
        context.Setup(c => c.ExecuteAssignmentRevisionAsync(20, It.IsAny<Func<CancellationToken, Task>>(), It.IsAny<CancellationToken>()))
            .Returns((long _, Func<CancellationToken, Task> operation, CancellationToken token) => operation(token));
        var currentUser = new Mock<ICurrentUserService>();
        currentUser.SetupGet(item => item.IsAuthenticated).Returns(true);
        currentUser.SetupGet(item => item.UserId).Returns(mentor.Id.ToString());
        var clock = new Mock<IDateTimeService>();
        clock.SetupGet(item => item.UtcNow).Returns(now);
        var handler = new ChangeAssignmentStatusCommandHandler(
            context.Object, currentUser.Object, clock.Object,
            Mock.Of<IMediator>(), Mock.Of<IAppNotificationPublisher>(), Mock.Of<IFileStorageService>());

        var exception = await Record.ExceptionAsync(() => handler.Handle(
            new ChangeAssignmentStatusCommand(assignment.Id, AssignmentStatus.Published, version),
            CancellationToken.None));

        Assert.IsType<ConflictException>(exception);
        context.Verify(item => item.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Handle_Publish_CreatesNotificationsAndPushesRealtimeAlertsToActiveStudents()
    {
        // Arrange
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
            Title = "Essay 1",
            Deadline = new DateTimeOffset(now.AddDays(7)),
            MaxScore = 100,
            Status = AssignmentStatus.Draft,
            UpdatedAt = version
        };

        var student1Enrollment = new Enrollment { Id = 1, ClassId = 10, StudentId = 101, Status = EnrollmentStatus.Active };
        var student2Enrollment = new Enrollment { Id = 2, ClassId = 10, StudentId = 102, Status = EnrollmentStatus.Active };
        var inactiveEnrollment = new Enrollment { Id = 3, ClassId = 10, StudentId = 103, Status = EnrollmentStatus.Dropped };

        var notifications = new List<Notification>();

        var context = new Mock<IApplicationDbContext>();
        context.SetupGet(item => item.Users).Returns(MockDbSetFactory.Create(new List<User> { mentor }).Object);
        context.SetupGet(item => item.Assignments).Returns(MockDbSetFactory.Create(new List<Assignment> { assignment }).Object);
        context.SetupGet(item => item.Enrollments).Returns(MockDbSetFactory.Create(new List<Enrollment> { student1Enrollment, student2Enrollment, inactiveEnrollment }).Object);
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
        context.Setup(c => c.ExecuteAssignmentRevisionAsync(20, It.IsAny<Func<CancellationToken, Task>>(), It.IsAny<CancellationToken>()))
            .Returns((long _, Func<CancellationToken, Task> operation, CancellationToken token) => operation(token));

        var currentUser = new Mock<ICurrentUserService>();
        currentUser.SetupGet(item => item.IsAuthenticated).Returns(true);
        currentUser.SetupGet(item => item.UserId).Returns(mentor.Id.ToString());

        var clock = new Mock<IDateTimeService>();
        clock.SetupGet(item => item.UtcNow).Returns(now);

        var realtimeMock = new Mock<INotificationRealtimeService>();
        var publisher = new Helix.Application.Common.Notifications.AppNotificationPublisher(
            context.Object, clock.Object, Microsoft.Extensions.Logging.Abstractions.NullLogger<Helix.Application.Common.Notifications.AppNotificationPublisher>.Instance, realtimeMock.Object);
        var handler = new ChangeAssignmentStatusCommandHandler(
            context.Object, currentUser.Object, clock.Object, Mock.Of<IMediator>(), publisher, Mock.Of<IFileStorageService>());

        // Act
        var result = await handler.Handle(
            new ChangeAssignmentStatusCommand(assignment.Id, AssignmentStatus.Published, version),
            CancellationToken.None);

        // Assert
        Assert.Equal(AssignmentStatus.Published, result.Status);
        Assert.Equal(2, notifications.Count);
        Assert.Contains(notifications, n => n.UserId == 101 && n.LinkUrl == "/student/assignments/20" && n.Type == NotificationType.NewAssignment);
        Assert.Contains(notifications, n => n.UserId == 102 && n.LinkUrl == "/student/assignments/20" && n.Type == NotificationType.NewAssignment);

        realtimeMock.Verify(r => r.PushNotificationAsync(
            101L,
            It.Is<Helix.Application.Features.Notifications.DTOs.NotificationDto>(dto =>
                dto.Id > 0
                && dto.Type == NotificationType.NewAssignment
                && dto.Title == "Bài tập mới"
                && dto.LinkUrl == "/student/assignments/20"),
            It.IsAny<CancellationToken>()), Times.Once);

        realtimeMock.Verify(r => r.PushNotificationAsync(
            102L,
            It.Is<Helix.Application.Features.Notifications.DTOs.NotificationDto>(dto =>
                dto.Id > 0
                && dto.Type == NotificationType.NewAssignment
                && dto.Title == "Bài tập mới"
                && dto.LinkUrl == "/student/assignments/20"),
            It.IsAny<CancellationToken>()), Times.Once);
    }
}
