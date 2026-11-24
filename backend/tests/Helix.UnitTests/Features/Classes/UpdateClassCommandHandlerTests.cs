using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Classes.Commands.UpdateClass;
using Helix.Application.Features.Classes.DTOs;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MockQueryable.Moq;
using Moq;

namespace Helix.UnitTests.Features.Classes;

using Program = Helix.Domain.Entities.Program;

public class UpdateClassCommandHandlerTests
{
    private readonly Mock<IApplicationDbContext> _contextMock = new();

    [Fact]
    public async Task Handle_WhenNewCapacityIsLessThanActiveEnrollments_ThrowsConflictException()
    {
        // Arrange (BR-09: Cannot decrease capacity below active students count)
        var course = new Course { Id = 1, Name = "Course 1", Program = new Program { Id = 1, Name = "Program" } };
        var activeEnrollments = new List<Enrollment>
        {
            new() { Id = 1, StudentId = 101, Status = EnrollmentStatus.Active },
            new() { Id = 2, StudentId = 102, Status = EnrollmentStatus.Active },
            new() { Id = 3, StudentId = 103, Status = EnrollmentStatus.Active },
        };

        var targetClass = new Class
        {
            Id = 5,
            CourseId = 1,
            Course = course,
            Name = "Class 5",
            Capacity = 30,
            Enrollments = activeEnrollments,
            Sessions = new List<Session>()
        };

        var classesMock = new List<Class> { targetClass }.BuildMockDbSet();
        _contextMock.Setup(c => c.Classes).Returns(classesMock.Object);

        AcademicTestData.Prepare(_contextMock);
        var handler = new UpdateClassCommandHandler(_contextMock.Object, AcademicTestData.Clock);
        // Attempt to shrink capacity to 2 when 3 students are enrolled!
        var command = new UpdateClassCommand(5, "Class 5", Capacity: 2, ClassStatus.Upcoming, null, null, null, null);

        // Act & Assert
        var ex = await Assert.ThrowsAsync<ConflictException>(() => handler.Handle(command, CancellationToken.None));
        Assert.Contains("BR-09", ex.Message);
    }

    [Fact]
    public async Task Handle_WithValidUpdate_UpdatesClassAndReturnsDto()
    {
        // Arrange
        var course = new Course { Id = 1, Name = "Course 1", Program = new Program { Id = 1, Name = "Program" } };
        var targetClass = new Class
        {
            Id = 5,
            CourseId = 1,
            Course = course,
            Name = "Old Name",
            Capacity = 20,
            Status = ClassStatus.Upcoming,
            Enrollments = new List<Enrollment>(),
            Sessions = new List<Session>()
        };

        var classesMock = new List<Class> { targetClass }.BuildMockDbSet();
        _contextMock.Setup(c => c.Classes).Returns(classesMock.Object);
        _contextMock.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()))
            .ReturnsAsync(1);

        AcademicTestData.Prepare(_contextMock);
        var handler = new UpdateClassCommandHandler(_contextMock.Object, AcademicTestData.Clock);
        var command = new UpdateClassCommand(
            5,
            "Updated Class Name",
            Capacity: 35,
            ClassStatus.InProgress,
            new DateOnly(2026, 9, 20),
            new DateOnly(2026, 12, 20),
            "Every Mon, Wed",
            null
        );

        // Act
        var result = await handler.Handle(command, CancellationToken.None);

        // Assert
        Assert.NotNull(result);
        Assert.Equal("Updated Class Name", result.Name);
        Assert.Equal(35, result.Capacity);
        Assert.Equal(ClassStatus.InProgress, result.Status);
        Assert.Equal(new DateOnly(2026, 9, 20), result.StartDate);

        _contextMock.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task Handle_WhenNewDeliveryPeriodExcludesExistingSession_ThrowsConflictException()
    {
        var course = new Course
        {
            Id = 1,
            Name = "Course 1",
            Program = new Program { Id = 1, Name = "Program" }
        };
        var targetClass = new Class
        {
            Id = 5,
            CourseId = 1,
            Course = course,
            Name = "Class 5",
            Capacity = 30,
            Status = ClassStatus.Upcoming,
            Enrollments = new List<Enrollment>(),
            Sessions = new List<Session>
            {
                new()
                {
                    Id = 10,
                    ClassId = 5,
                    MentorId = 50,
                    SessionDate = new DateOnly(2026, 11, 15),
                    StartTime = new TimeOnly(18, 0),
                    EndTime = new TimeOnly(19, 30),
                    Status = SessionStatus.Upcoming
                }
            }
        };
        _contextMock.Setup(context => context.Classes)
            .Returns(new List<Class> { targetClass }.BuildMockDbSet().Object);

        AcademicTestData.Prepare(_contextMock);
        var handler = new UpdateClassCommandHandler(_contextMock.Object, AcademicTestData.Clock);
        var command = new UpdateClassCommand(
            5,
            targetClass.Name,
            targetClass.Capacity,
            targetClass.Status,
            new DateOnly(2026, 9, 1),
            new DateOnly(2026, 10, 31),
            null,
            null);

        var exception = await Assert.ThrowsAsync<ConflictException>(
            () => handler.Handle(command, CancellationToken.None));

        Assert.Contains("Review and replace timetable", exception.Message);
        _contextMock.Verify(context => context.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Handle_WhenSavedScheduleConflictsWithMentorClass_ThrowsConflictException()
    {
        // Arrange
        var program = new Program { Id = 1, Name = "Program", Status = ProgramStatus.Active };
        var course = new Course { Id = 1, Name = "Course 1", Program = program };
        var mentor = new User { Id = 50, FullName = "Mentor", Role = UserRole.Mentor, Status = UserStatus.Active };
        var targetClass = new Class
        {
            Id = 5,
            CourseId = course.Id,
            Course = course,
            Name = "Target Class",
            Capacity = 30,
            Status = ClassStatus.Upcoming,
            MentorId = mentor.Id,
            Mentor = mentor,
            StartDate = new DateOnly(2026, 9, 1),
            EndDate = new DateOnly(2026, 12, 1),
            Enrollments = [],
            Sessions = [],
        };
        var otherClass = new Class
        {
            Id = 6,
            CourseId = course.Id,
            Course = course,
            Name = "Existing Class",
            Status = ClassStatus.InProgress,
            MentorId = mentor.Id,
            StartDate = new DateOnly(2026, 9, 1),
            EndDate = new DateOnly(2026, 12, 1),
            ScheduleSlots =
            [
                new ClassScheduleSlot(DayOfWeek.Monday, new TimeOnly(19, 0), new TimeOnly(20, 30)),
            ],
            Sessions = [],
        };
        _contextMock.Setup(context => context.Classes)
            .Returns(new List<Class> { targetClass, otherClass }.BuildMockDbSet().Object);
        AcademicTestData.Prepare(_contextMock);
        var handler = new UpdateClassCommandHandler(_contextMock.Object, AcademicTestData.Clock);
        var command = new UpdateClassCommand(
            targetClass.Id,
            targetClass.Name,
            targetClass.Capacity,
            targetClass.Status,
            targetClass.StartDate,
            targetClass.EndDate,
            null,
            mentor.Id,
            [
                new ClassScheduleSlotDto(DayOfWeek.Monday, new TimeOnly(18, 30), new TimeOnly(19, 30)),
            ]);

        // Act & Assert
        var exception = await Assert.ThrowsAsync<ConflictException>(
            () => handler.Handle(command, CancellationToken.None));
        Assert.Contains("Existing Class", exception.Message);
        _contextMock.Verify(context => context.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Handle_WhenMentorChanged_EnqueuesNotificationsForNewAndOldMentorAndDispatchesRealtime()
    {
        // Arrange
        var course = new Course
        {
            Id = 1,
            Name = "English A2",
            Status = CourseStatus.Active,
            Program = new Program { Id = 1, Name = "Program A", Status = ProgramStatus.Active }
        };

        var oldMentor = new User { Id = 10, FullName = "Old Mentor", Role = UserRole.Mentor, Status = UserStatus.Active };
        var newMentor = new User { Id = 20, FullName = "New Mentor", Role = UserRole.Mentor, Status = UserStatus.Active };

        var targetClass = new Class
        {
            Id = 5,
            CourseId = course.Id,
            Course = course,
            Name = "Class 5",
            Status = ClassStatus.Upcoming,
            MentorId = oldMentor.Id,
            Mentor = oldMentor,
            Capacity = 30,
            Enrollments = [],
            Sessions = []
        };

        _contextMock.Setup(c => c.Classes)
            .Returns(new List<Class> { targetClass }.BuildMockDbSet().Object);
        _contextMock.Setup(c => c.Users)
            .Returns(new List<User> { oldMentor, newMentor }.BuildMockDbSet().Object);
        _contextMock.Setup(c => c.Sessions)
            .Returns(new List<Session>().BuildMockDbSet().Object);
        _contextMock.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()))
            .ReturnsAsync(1);

        AcademicTestData.Prepare(_contextMock);
        var publisherMock = new Mock<IAppNotificationPublisher>();
        var handler = new UpdateClassCommandHandler(_contextMock.Object, AcademicTestData.Clock, publisherMock.Object);

        var command = new UpdateClassCommand(
            targetClass.Id,
            targetClass.Name,
            targetClass.Capacity,
            targetClass.Status,
            targetClass.StartDate,
            targetClass.EndDate,
            null,
            newMentor.Id
        );

        // Act
        var result = await handler.Handle(command, CancellationToken.None);

        // Assert
        Assert.NotNull(result);
        Assert.Equal(newMentor.Id, result.MentorId);
        // Notifies new mentor
        publisherMock.Verify(p => p.Enqueue(
            newMentor.Id,
            NotificationType.MentorAssigned,
            It.Is<string>(t => t.Contains("Class 5")),
            It.Is<string>(c => c.Contains("English A2")),
            "/mentor/classes/5"), Times.Once);
        // Notifies old mentor
        publisherMock.Verify(p => p.Enqueue(
            oldMentor.Id,
            NotificationType.MentorAssigned,
            It.Is<string>(t => t.Contains("Class 5")),
            It.Is<string>(c => c.Contains("không còn phụ trách")),
            "/mentor/classes"), Times.Once);
        publisherMock.Verify(p => p.DispatchQueuedRealtimeAsync(It.IsAny<CancellationToken>()), Times.Once);
    }
}
