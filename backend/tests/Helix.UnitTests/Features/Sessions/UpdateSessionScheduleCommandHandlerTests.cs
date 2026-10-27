using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Sessions.Commands.UpdateSessionSchedule;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.UnitTests.TestSupport;
using Moq;

namespace Helix.UnitTests.Features.Sessions;

public class UpdateSessionScheduleCommandHandlerTests
{
    [Theory]
    [InlineData(ClassStatus.Upcoming, false)]
    [InlineData(ClassStatus.InProgress, false)]
    [InlineData(ClassStatus.InProgress, true)]
    public async Task UpdateSchedule_OpenClass_AllowsIndividualSessionChanges(ClassStatus classStatus, bool changeMentor)
    {
        // Arrange
        var updatedAt = new DateTimeOffset(2026, 9, 14, 10, 0, 0, TimeSpan.Zero);
        var coordinator = new User
        {
            Id = 1,
            FullName = "Coordinator",
            Role = UserRole.Coordinator,
            Status = UserStatus.Active
        };
        var mentor = new User
        {
            Id = 2,
            FullName = "Mentor",
            Role = UserRole.Mentor,
            Status = UserStatus.Active
        };
        var program = new Helix.Domain.Entities.Program
        {
            Id = 3,
            CoordinatorId = 999
        };
        var course = new Course
        {
            Id = 4,
            ProgramId = program.Id,
            Program = program
        };
        var classEntity = new Class
        {
            Id = 5,
            Status = classStatus,
            Name = "Practice Class",
            CourseId = course.Id,
            Course = course,
            StartDate = new DateOnly(2026, 9, 1),
            EndDate = new DateOnly(2026, 12, 31)
        };
        var session = new Session
        {
            Id = 6,
            ClassId = classEntity.Id,
            Class = classEntity,
            MentorId = mentor.Id,
            Mentor = mentor,
            SessionDate = new DateOnly(2026, 9, 14),
            StartTime = new TimeOnly(19, 0),
            EndTime = new TimeOnly(20, 0),
            Status = SessionStatus.Upcoming,
            UpdatedAt = updatedAt
        };
        var substitute = new User { Id = 7, FullName = "Substitute", Role = UserRole.Mentor, Status = UserStatus.Active };
        var selectedMentor = changeMentor ? substitute : mentor;
        var users = new List<User> { coordinator, mentor, substitute };
        var sessions = new List<Session> { session };
        var context = Helix.UnitTests.TestSupport.MockDbSetFactory.CreateContext();
        context.SetupGet(item => item.Users).Returns(MockDbSetFactory.Create(users).Object);
        context.SetupGet(item => item.Sessions).Returns(MockDbSetFactory.Create(sessions).Object);
        context.SetupGet(item => item.Classes).Returns(MockDbSetFactory.Create(new List<Class> { classEntity }).Object);
        context.Setup(item => item.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);
        var currentUser = new Mock<ICurrentUserService>();
        currentUser.SetupGet(item => item.IsAuthenticated).Returns(true);
        currentUser.SetupGet(item => item.UserId).Returns(coordinator.Id.ToString());
        Classes.AcademicTestData.Prepare(context);
        var publisher = new Mock<IAppNotificationPublisher>();
        var handler = new UpdateSessionScheduleCommandHandler(context.Object, currentUser.Object, Classes.AcademicTestData.Clock, publisher.Object);
        var command = new UpdateSessionScheduleCommand(
            session.Id,
            selectedMentor.Id,
            session.SessionDate,
            session.StartTime,
            session.EndTime,
            "https://meet.google.com/example-room",
            updatedAt);

        // Act
        var result = await handler.Handle(command, CancellationToken.None);

        // Assert
        publisher.Verify(p => p.EnqueueMany(It.IsAny<IEnumerable<long>>(), NotificationType.SessionChanged, It.IsAny<string>(), It.IsAny<string>(), "/student/timetable"), Times.Once);
        publisher.Verify(p => p.DispatchQueuedRealtimeAsync(It.IsAny<CancellationToken>()), Times.Once);
        if (changeMentor)
        {
            // Old mentor notification
            publisher.Verify(p => p.Enqueue(mentor.Id, NotificationType.SessionChanged, It.Is<string>(t => t.Contains("Điều chỉnh")), It.Is<string>(c => c.Contains("không còn phụ trách")), "/mentor/timetable"), Times.Once);
            // New mentor notification
            publisher.Verify(p => p.Enqueue(substitute.Id, NotificationType.SessionChanged, It.Is<string>(t => t.Contains("Phân công")), It.Is<string>(c => c.Contains("được phân công")), "/mentor/timetable"), Times.Once);
        }
        else
        {
            publisher.Verify(p => p.Enqueue(mentor.Id, NotificationType.SessionChanged, It.IsAny<string>(), It.IsAny<string>(), "/mentor/timetable"), Times.Once);
        }
        Assert.Equal("https://meet.google.com/example-room", session.MeetingLink);
        Assert.Equal(session.MeetingLink, result.MeetingLink);
        Assert.Same(selectedMentor, session.Mentor);
        Assert.Equal(selectedMentor.Id, result.MentorId);
        context.Verify(item => item.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task UpdateSchedule_WhenNoOp_DoesNotEnqueueNotification()
    {
        // Arrange
        var updatedAt = new DateTimeOffset(2026, 9, 14, 10, 0, 0, TimeSpan.Zero);
        var coordinator = new User { Id = 1, FullName = "Coordinator", Role = UserRole.Coordinator, Status = UserStatus.Active };
        var mentor = new User { Id = 2, FullName = "Mentor", Role = UserRole.Mentor, Status = UserStatus.Active };
        var program = new Helix.Domain.Entities.Program { Id = 3, CoordinatorId = 999 };
        var course = new Course { Id = 4, ProgramId = program.Id, Program = program };
        var classEntity = new Class
        {
            Id = 5,
            Status = ClassStatus.InProgress,
            Name = "Class 1",
            CourseId = course.Id,
            Course = course,
            StartDate = new DateOnly(2026, 9, 1),
            EndDate = new DateOnly(2026, 12, 31)
        };
        var session = new Session
        {
            Id = 6,
            ClassId = classEntity.Id,
            Class = classEntity,
            MentorId = mentor.Id,
            Mentor = mentor,
            SessionDate = new DateOnly(2026, 9, 14),
            StartTime = new TimeOnly(19, 0),
            EndTime = new TimeOnly(20, 0),
            MeetingLink = "https://meet.google.com/existing",
            Status = SessionStatus.Upcoming,
            UpdatedAt = updatedAt
        };
        var context = Helix.UnitTests.TestSupport.MockDbSetFactory.CreateContext();
        context.SetupGet(item => item.Users).Returns(MockDbSetFactory.Create(new List<User> { coordinator, mentor }).Object);
        context.SetupGet(item => item.Sessions).Returns(MockDbSetFactory.Create(new List<Session> { session }).Object);
        context.SetupGet(item => item.Classes).Returns(MockDbSetFactory.Create(new List<Class> { classEntity }).Object);
        context.Setup(item => item.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);
        var currentUser = new Mock<ICurrentUserService>();
        currentUser.SetupGet(item => item.IsAuthenticated).Returns(true);
        currentUser.SetupGet(item => item.UserId).Returns(coordinator.Id.ToString());
        Classes.AcademicTestData.Prepare(context);
        var publisher = new Mock<IAppNotificationPublisher>();
        var handler = new UpdateSessionScheduleCommandHandler(context.Object, currentUser.Object, Classes.AcademicTestData.Clock, publisher.Object);

        // Command with exactly same data (no-op)
        var command = new UpdateSessionScheduleCommand(
            session.Id,
            session.MentorId,
            session.SessionDate,
            session.StartTime,
            session.EndTime,
            session.MeetingLink,
            updatedAt);

        // Act
        var result = await handler.Handle(command, CancellationToken.None);

        // Assert: No notification enqueued
        publisher.Verify(p => p.Enqueue(It.IsAny<long>(), It.IsAny<NotificationType>(), It.IsAny<string>(), It.IsAny<string>(), It.IsAny<string>()), Times.Never);
        publisher.Verify(p => p.EnqueueMany(It.IsAny<IEnumerable<long>>(), It.IsAny<NotificationType>(), It.IsAny<string>(), It.IsAny<string>(), It.IsAny<string>()), Times.Never);
        publisher.Verify(p => p.DispatchQueuedRealtimeAsync(It.IsAny<CancellationToken>()), Times.Once);
        Assert.NotNull(result);
    }

    [Fact]
    public async Task UpdateSchedule_OnlyTimeChanged_FormatsContentWithTimeSpan()
    {
        // Arrange
        var updatedAt = new DateTimeOffset(2026, 9, 14, 10, 0, 0, TimeSpan.Zero);
        var coordinator = new User { Id = 1, FullName = "Coordinator", Role = UserRole.Coordinator, Status = UserStatus.Active };
        var mentor = new User { Id = 2, FullName = "Mentor", Role = UserRole.Mentor, Status = UserStatus.Active };
        var program = new Helix.Domain.Entities.Program { Id = 3, CoordinatorId = 999 };
        var course = new Course { Id = 4, ProgramId = program.Id, Program = program };
        var classEntity = new Class
        {
            Id = 5,
            Status = ClassStatus.InProgress,
            Name = "Class 1",
            CourseId = course.Id,
            Course = course,
            StartDate = new DateOnly(2026, 9, 1),
            EndDate = new DateOnly(2026, 12, 31)
        };
        var session = new Session
        {
            Id = 6,
            ClassId = classEntity.Id,
            Class = classEntity,
            MentorId = mentor.Id,
            Mentor = mentor,
            SessionDate = new DateOnly(2026, 9, 14),
            StartTime = new TimeOnly(19, 0),
            EndTime = new TimeOnly(20, 0),
            MeetingLink = null,
            Status = SessionStatus.Upcoming,
            UpdatedAt = updatedAt
        };
        var context = Helix.UnitTests.TestSupport.MockDbSetFactory.CreateContext();
        context.SetupGet(item => item.Users).Returns(MockDbSetFactory.Create(new List<User> { coordinator, mentor }).Object);
        context.SetupGet(item => item.Sessions).Returns(MockDbSetFactory.Create(new List<Session> { session }).Object);
        context.SetupGet(item => item.Classes).Returns(MockDbSetFactory.Create(new List<Class> { classEntity }).Object);
        context.Setup(item => item.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);
        var currentUser = new Mock<ICurrentUserService>();
        currentUser.SetupGet(item => item.IsAuthenticated).Returns(true);
        currentUser.SetupGet(item => item.UserId).Returns(coordinator.Id.ToString());
        Classes.AcademicTestData.Prepare(context);
        var publisher = new Mock<IAppNotificationPublisher>();
        var handler = new UpdateSessionScheduleCommandHandler(context.Object, currentUser.Object, Classes.AcademicTestData.Clock, publisher.Object);

        // Command with same date, but different time: 20:00 -> 21:00
        var command = new UpdateSessionScheduleCommand(
            session.Id,
            session.MentorId,
            session.SessionDate,
            new TimeOnly(20, 0),
            new TimeOnly(21, 0),
            null,
            updatedAt);

        // Act
        await handler.Handle(command, CancellationToken.None);

        // Assert: Content says đổi giờ from 19:00 - 20:00 to 20:00 - 21:00
        publisher.Verify(p => p.EnqueueMany(
            It.IsAny<IEnumerable<long>>(),
            NotificationType.SessionChanged,
            "Đổi lịch buổi học - Class 1",
            It.Is<string>(c => c.Contains("đổi giờ từ 19:00 - 20:00 sang 20:00 - 21:00")),
            "/student/timetable"), Times.Once);
    }

    [Fact]
    public async Task UpdateSchedule_OnlyLinkChanged_SetsMatchingTitleAndContent()
    {
        // Arrange
        var updatedAt = new DateTimeOffset(2026, 9, 14, 10, 0, 0, TimeSpan.Zero);
        var coordinator = new User { Id = 1, FullName = "Coordinator", Role = UserRole.Coordinator, Status = UserStatus.Active };
        var mentor = new User { Id = 2, FullName = "Mentor", Role = UserRole.Mentor, Status = UserStatus.Active };
        var program = new Helix.Domain.Entities.Program { Id = 3, CoordinatorId = 999 };
        var course = new Course { Id = 4, ProgramId = program.Id, Program = program };
        var classEntity = new Class
        {
            Id = 5,
            Status = ClassStatus.InProgress,
            Name = "Class 1",
            CourseId = course.Id,
            Course = course,
            StartDate = new DateOnly(2026, 9, 1),
            EndDate = new DateOnly(2026, 12, 31)
        };
        var session = new Session
        {
            Id = 6,
            ClassId = classEntity.Id,
            Class = classEntity,
            MentorId = mentor.Id,
            Mentor = mentor,
            SessionDate = new DateOnly(2026, 9, 14),
            StartTime = new TimeOnly(19, 0),
            EndTime = new TimeOnly(20, 0),
            MeetingLink = "https://meet.google.com/old-link",
            Status = SessionStatus.Upcoming,
            UpdatedAt = updatedAt
        };
        var context = Helix.UnitTests.TestSupport.MockDbSetFactory.CreateContext();
        context.SetupGet(item => item.Users).Returns(MockDbSetFactory.Create(new List<User> { coordinator, mentor }).Object);
        context.SetupGet(item => item.Sessions).Returns(MockDbSetFactory.Create(new List<Session> { session }).Object);
        context.SetupGet(item => item.Classes).Returns(MockDbSetFactory.Create(new List<Class> { classEntity }).Object);
        context.Setup(item => item.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);
        var currentUser = new Mock<ICurrentUserService>();
        currentUser.SetupGet(item => item.IsAuthenticated).Returns(true);
        currentUser.SetupGet(item => item.UserId).Returns(coordinator.Id.ToString());
        Classes.AcademicTestData.Prepare(context);
        var publisher = new Mock<IAppNotificationPublisher>();
        var handler = new UpdateSessionScheduleCommandHandler(context.Object, currentUser.Object, Classes.AcademicTestData.Clock, publisher.Object);

        // Command with same date/time/mentor, but new link
        var command = new UpdateSessionScheduleCommand(
            session.Id,
            session.MentorId,
            session.SessionDate,
            session.StartTime,
            session.EndTime,
            "https://meet.google.com/new-link",
            updatedAt);

        // Act
        await handler.Handle(command, CancellationToken.None);

        // Assert: Title says "Cập nhật link phòng học - Class 1" and content says "đã cập nhật link phòng học"
        publisher.Verify(p => p.EnqueueMany(
            It.IsAny<IEnumerable<long>>(),
            NotificationType.SessionChanged,
            "Cập nhật link phòng học - Class 1",
            It.Is<string>(c => c.Contains("đã cập nhật link phòng học")),
            "/student/timetable"), Times.Once);
    }
}
