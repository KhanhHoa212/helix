using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Classes.Commands.AssignMentor;
using Helix.Application.Features.Notifications.DTOs;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MockQueryable.Moq;
using Moq;

namespace Helix.UnitTests.Features.Classes;

using Program = Helix.Domain.Entities.Program;

public class AssignMentorToClassCommandHandlerTests
{
    private readonly Mock<IApplicationDbContext> _contextMock = new();
    private readonly Mock<INotificationRealtimeService> _realtimeMock = new();
    private readonly Mock<IDateTimeService> _clockMock = new();

    public AssignMentorToClassCommandHandlerTests()
    {
        _contextMock.Setup(c => c.Notifications).Returns(new List<Notification>().BuildMockDbSet().Object);
        _clockMock.Setup(c => c.UtcNow).Returns(AcademicTestData.Clock.UtcNow);
    }

    private AssignMentorToClassCommandHandler CreateHandler(INotificationRealtimeService? realtime = null)
    {
        AcademicTestData.Prepare(_contextMock);
        var publisher = new Helix.Application.Common.Notifications.AppNotificationPublisher(
            _contextMock.Object,
            _clockMock.Object,
            Microsoft.Extensions.Logging.Abstractions.NullLogger<Helix.Application.Common.Notifications.AppNotificationPublisher>.Instance,
            realtime ?? _realtimeMock.Object);
        return new(_contextMock.Object, publisher, _clockMock.Object);
    }

    [Fact]
    public async Task Handle_WithValidActiveMentor_AssignsMentorAndReturnsDto()
    {
        // Arrange
        var course = new Course { Id = 1, Name = "Course 1", Program = new Program { Id = 1, Name = "Program" } };
        var targetClass = new Class
        {
            Id = 10,
            CourseId = 1,
            Course = course,
            Name = "Class 10",
            MentorId = null,
            Enrollments = new List<Enrollment>(),
            Sessions = new List<Session>()
        };

        var mentorUser = new User
        {
            Id = 50,
            FullName = "Nguyen Van Mentor",
            Email = "mentor@helix.com",
            Role = UserRole.Mentor,
            Status = UserStatus.Active
        };

        var classesMock = new List<Class> { targetClass }.BuildMockDbSet();
        var usersMock = new List<User> { mentorUser }.BuildMockDbSet();

        _contextMock.Setup(c => c.Classes).Returns(classesMock.Object);
        _contextMock.Setup(c => c.Users).Returns(usersMock.Object);
        _contextMock.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()))
            .ReturnsAsync(1);

        var handler = CreateHandler();
        var command = new AssignMentorToClassCommand(10, 50);

        // Act
        var result = await handler.Handle(command, CancellationToken.None);

        // Assert
        Assert.NotNull(result);
        Assert.Equal(50, result.MentorId);
        Assert.Equal("Nguyen Van Mentor", result.MentorName);
        Assert.Equal(50, targetClass.MentorId);

        _contextMock.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task Handle_WhenMentorIsNotActive_ThrowsConflictException()
    {
        // Arrange
        var targetClass = new Class { Id = 10, Course = new Course { Program = new Program() } };
        var inactiveMentor = new User
        {
            Id = 60,
            FullName = "Inactive Mentor",
            Role = UserRole.Mentor,
            Status = UserStatus.Inactive
        };

        var classesMock = new List<Class> { targetClass }.BuildMockDbSet();
        var usersMock = new List<User> { inactiveMentor }.BuildMockDbSet();

        _contextMock.Setup(c => c.Classes).Returns(classesMock.Object);
        _contextMock.Setup(c => c.Users).Returns(usersMock.Object);

        var handler = CreateHandler();
        var command = new AssignMentorToClassCommand(10, 60);

        // Act & Assert
        await Assert.ThrowsAsync<ConflictException>(() => handler.Handle(command, CancellationToken.None));
    }

    [Fact]
    public async Task Handle_WhenUserIsNotMentor_ThrowsConflictException()
    {
        // Arrange
        var targetClass = new Class { Id = 10, Course = new Course { Program = new Program() } };
        var studentUser = new User
        {
            Id = 70,
            FullName = "Student User",
            Role = UserRole.Student,
            Status = UserStatus.Active
        };

        var classesMock = new List<Class> { targetClass }.BuildMockDbSet();
        var usersMock = new List<User> { studentUser }.BuildMockDbSet();

        _contextMock.Setup(c => c.Classes).Returns(classesMock.Object);
        _contextMock.Setup(c => c.Users).Returns(usersMock.Object);

        var handler = CreateHandler();
        var command = new AssignMentorToClassCommand(10, 70);

        // Act & Assert
        await Assert.ThrowsAsync<ConflictException>(() => handler.Handle(command, CancellationToken.None));
    }

    [Fact]
    public async Task Handle_WhenClassIsArchived_ThrowsConflictException()
    {
        // Arrange
        var targetClass = new Class
        {
            Id = 10,
            Status = ClassStatus.Archived,
            Course = new Course { Program = new Program() }
        };

        var classesMock = new List<Class> { targetClass }.BuildMockDbSet();
        _contextMock.Setup(c => c.Classes).Returns(classesMock.Object);

        var handler = CreateHandler();
        var command = new AssignMentorToClassCommand(10, 50);

        // Act & Assert
        var ex = await Assert.ThrowsAsync<ConflictException>(() => handler.Handle(command, CancellationToken.None));
        Assert.Contains("lưu trữ", ex.Message);
    }

    [Fact]
    public async Task Handle_WhenClassHasCompletedSession_RejectsBulkMentorChange()
    {
        // Arrange
        var course = new Course { Id = 1, Name = "Course 1", Program = new Program { Id = 1, Name = "Program" } };
        var upcomingSession = new Session
        {
            Id = 101,
            ClassId = 10,
            MentorId = 30,
            Status = SessionStatus.Upcoming,
            SessionDate = new DateOnly(2026, 9, 20),
            StartTime = new TimeOnly(19, 0),
            EndTime = new TimeOnly(20, 30)
        };
        var completedSession = new Session
        {
            Id = 102,
            ClassId = 10,
            MentorId = 30,
            Status = SessionStatus.Done,
            SessionDate = new DateOnly(2026, 9, 10),
            StartTime = new TimeOnly(19, 0),
            EndTime = new TimeOnly(20, 30)
        };

        var targetClass = new Class
        {
            Id = 10,
            CourseId = 1,
            Course = course,
            Name = "Class 10",
            MentorId = 30,
            Enrollments = new List<Enrollment>(),
            Sessions = new List<Session> { upcomingSession, completedSession }
        };

        var mentorUser = new User
        {
            Id = 50,
            FullName = "New Mentor",
            Role = UserRole.Mentor,
            Status = UserStatus.Active
        };

        var classesMock = new List<Class> { targetClass }.BuildMockDbSet();
        var usersMock = new List<User> { mentorUser }.BuildMockDbSet();
        var sessionsMock = new List<Session> { upcomingSession, completedSession }.BuildMockDbSet();

        _contextMock.Setup(c => c.Classes).Returns(classesMock.Object);
        _contextMock.Setup(c => c.Users).Returns(usersMock.Object);
        _contextMock.Setup(c => c.Sessions).Returns(sessionsMock.Object);
        _contextMock.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()))
            .ReturnsAsync(1);

        var handler = CreateHandler();
        var command = new AssignMentorToClassCommand(10, 50);

        // Act
        await Assert.ThrowsAsync<ConflictException>(() => handler.Handle(command, CancellationToken.None));

        // Delivery history must not be changed by a class-level reassignment.
        Assert.Equal(30, targetClass.MentorId);
        Assert.Equal(30, upcomingSession.MentorId);
        Assert.Equal(30, completedSession.MentorId);
        _contextMock.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Handle_WhenTargetClassSlotsConflictWithOtherMentorClass_ThrowsConflictException()
    {
        // Arrange
        var course = new Course { Id = 1, Name = "Course 1", Program = new Program { Id = 1, Name = "Program", Status = ProgramStatus.Active } };
        var targetClass = new Class
        {
            Id = 10,
            CourseId = 1,
            Course = course,
            Name = "Class Target",
            MentorId = null,
            StartDate = new DateOnly(2026, 9, 1),
            EndDate = new DateOnly(2026, 11, 30),
            ScheduleSlots = new List<ClassScheduleSlot>
            {
                new(DayOfWeek.Monday, new TimeOnly(18, 0), new TimeOnly(19, 30))
            },
            Enrollments = new List<Enrollment>(),
            Sessions = new List<Session>()
        };

        var otherClass = new Class
        {
            Id = 20,
            CourseId = 1,
            Course = course,
            Name = "Class Existing",
            MentorId = 50,
            StartDate = new DateOnly(2026, 9, 15),
            EndDate = new DateOnly(2026, 12, 15),
            ScheduleSlots = new List<ClassScheduleSlot>
            {
                new(DayOfWeek.Monday, new TimeOnly(18, 30), new TimeOnly(20, 0)) // Overlaps on Monday
            },
            Enrollments = new List<Enrollment>(),
            Sessions = new List<Session>()
        };

        var mentorUser = new User
        {
            Id = 50,
            FullName = "Mentor Tuan",
            Role = UserRole.Mentor,
            Status = UserStatus.Active
        };

        var classesMock = new List<Class> { targetClass, otherClass }.BuildMockDbSet();
        var usersMock = new List<User> { mentorUser }.BuildMockDbSet();

        _contextMock.Setup(c => c.Classes).Returns(classesMock.Object);
        _contextMock.Setup(c => c.Users).Returns(usersMock.Object);

        var handler = CreateHandler();
        var command = new AssignMentorToClassCommand(10, 50);

        // Act & Assert
        var ex = await Assert.ThrowsAsync<ConflictException>(() => handler.Handle(command, CancellationToken.None));
        Assert.Contains("overlapping recurring schedule", ex.Message);
        Assert.Contains("Class Existing", ex.Message);
    }

    [Fact]
    public async Task Handle_WhenMentorAssigned_CreatesInAppNotificationAndPushesRealtimeAlert()
    {
        // Arrange
        var course = new Course { Id = 1, Name = "Course 1", Program = new Program { Id = 1, Name = "Program" } };
        var targetClass = new Class
        {
            Id = 10,
            CourseId = 1,
            Course = course,
            Name = "Class 10",
            MentorId = null,
            Enrollments = new List<Enrollment>(),
            Sessions = new List<Session>()
        };

        var mentorUser = new User
        {
            Id = 50,
            FullName = "Nguyen Van Mentor",
            Email = "mentor@helix.com",
            Role = UserRole.Mentor,
            Status = UserStatus.Active
        };

        var notifications = new List<Notification>();
        var notifDbSetMock = notifications.BuildMockDbSet();
        notifDbSetMock.Setup(d => d.Add(It.IsAny<Notification>()))
            .Callback<Notification>(n => notifications.Add(n));

        var classesMock = new List<Class> { targetClass }.BuildMockDbSet();
        var usersMock = new List<User> { mentorUser }.BuildMockDbSet();

        _contextMock.Setup(c => c.Classes).Returns(classesMock.Object);
        _contextMock.Setup(c => c.Users).Returns(usersMock.Object);
        _contextMock.Setup(c => c.Notifications).Returns(notifDbSetMock.Object);
        var nextNotifId = 1L;
        _contextMock.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()))
            .Callback(() =>
            {
                foreach (var n in notifications.Where(x => x.Id == 0))
                {
                    n.Id = nextNotifId++;
                }
            })
            .ReturnsAsync(1);

        var realtimeMock = new Mock<INotificationRealtimeService>();
        var handler = CreateHandler(realtimeMock.Object);
        var command = new AssignMentorToClassCommand(10, 50);

        // Act
        var result = await handler.Handle(command, CancellationToken.None);

        // Assert
        Assert.NotNull(result);
        var notif = Assert.Single(notifications);
        Assert.Equal(50, notif.UserId);
        Assert.Contains("Class 10", notif.Title);
        Assert.Contains("Course 1", notif.Content);
        Assert.Equal("/mentor/classes/10", notif.LinkUrl);
        Assert.False(notif.IsRead);
        Assert.Equal(_clockMock.Object.UtcNow, notif.CreatedAt.UtcDateTime);

        realtimeMock.Verify(r => r.PushNotificationAsync(
            50,
            It.Is<NotificationDto>(dto =>
                dto != null
                && dto.Title != null && dto.Title.Contains("Class 10")
                && dto.Content != null && dto.Content.Contains("Course 1")
                && dto.LinkUrl == "/mentor/classes/10"
                && dto.CreatedAt == notif.CreatedAt),
            It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task Handle_WhenSameMentorAndSessionsAlreadyAssigned_DoesNotEnqueueNotification()
    {
        // Arrange
        var course = new Course { Id = 1, Name = "Course 1", Program = new Program { Id = 1, Name = "Program" } };
        var targetClass = new Class
        {
            Id = 10,
            CourseId = 1,
            Course = course,
            Name = "Class 10",
            MentorId = 50,
            Enrollments = new List<Enrollment>(),
            Sessions = new List<Session>
            {
                new Session
                {
                    Id = 100,
                    ClassId = 10,
                    MentorId = 50,
                    Status = SessionStatus.Upcoming,
                    SessionDate = new DateOnly(2026, 12, 1),
                    StartTime = new TimeOnly(19, 0),
                    EndTime = new TimeOnly(20, 30)
                }
            }
        };

        var mentorUser = new User
        {
            Id = 50,
            FullName = "Nguyen Van Mentor",
            Email = "mentor@helix.com",
            Role = UserRole.Mentor,
            Status = UserStatus.Active
        };

        var notifications = new List<Notification>();
        var notifDbSetMock = notifications.BuildMockDbSet();
        notifDbSetMock.Setup(d => d.Add(It.IsAny<Notification>())).Callback<Notification>(n => notifications.Add(n));

        var classesMock = new List<Class> { targetClass }.BuildMockDbSet();
        var usersMock = new List<User> { mentorUser }.BuildMockDbSet();

        _contextMock.Setup(c => c.Classes).Returns(classesMock.Object);
        _contextMock.Setup(c => c.Users).Returns(usersMock.Object);
        _contextMock.Setup(c => c.Notifications).Returns(notifDbSetMock.Object);
        _contextMock.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);

        var realtimeMock = new Mock<INotificationRealtimeService>();
        var handler = CreateHandler(realtimeMock.Object);
        var command = new AssignMentorToClassCommand(10, 50);

        // Act
        var result = await handler.Handle(command, CancellationToken.None);

        // Assert: No notification enqueued
        Assert.NotNull(result);
        Assert.Empty(notifications);
        realtimeMock.Verify(r => r.PushNotificationAsync(It.IsAny<long>(), It.IsAny<NotificationDto>(), It.IsAny<CancellationToken>()), Times.Never);
        realtimeMock.Verify(r => r.PushNotificationsAsync(It.IsAny<IEnumerable<long>>(), It.IsAny<NotificationDto>(), It.IsAny<CancellationToken>()), Times.Never);
    }
}

