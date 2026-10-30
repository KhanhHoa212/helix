using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Notifications.DTOs;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MockQueryable.Moq;
using Moq;

namespace Helix.UnitTests.Features.AcademicCore;

using Program = Helix.Domain.Entities.Program;

internal sealed class AcademicCoreFixture
{
    public Mock<IApplicationDbContext> Db { get; } = Helix.UnitTests.TestSupport.MockDbSetFactory.CreateContext();
    public Mock<INotificationRealtimeService> Realtime { get; } = new();
    public IDateTimeService Clock { get; } = Mock.Of<IDateTimeService>(c =>
        c.UtcNow == new DateTime(2026, 10, 6, 12, 0, 0, DateTimeKind.Utc));
    public IAppNotificationPublisher Publisher { get; }
    public List<Program> Programs { get; } = [];
    public List<Course> Courses { get; } = [];
    public List<Class> Classes { get; } = [];
    public List<User> Users { get; } = [];
    public List<Session> Sessions { get; } = [];
    public List<Notification> Notifications { get; } = [];

    public AcademicCoreFixture()
    {
        Db.Setup(c => c.ExecuteProgramConfigurationAsync(It.IsAny<long>(), It.IsAny<Func<CancellationToken, Task>>(), It.IsAny<CancellationToken>()))
            .Returns<long, Func<CancellationToken, Task>, CancellationToken>((_, operation, token) => operation(token));
        Db.SetupGet(c => c.Programs).Returns(Programs.BuildMockDbSet().Object);
        var courses = Courses.BuildMockDbSet();
        courses.Setup(c => c.Add(It.IsAny<Course>())).Callback<Course>(Courses.Add);
        Db.SetupGet(c => c.Courses).Returns(courses.Object);
        var classes = Classes.BuildMockDbSet();
        classes.Setup(c => c.Add(It.IsAny<Class>())).Callback<Class>(Classes.Add);
        Db.SetupGet(c => c.Classes).Returns(classes.Object);
        Db.SetupGet(c => c.Users).Returns(Users.BuildMockDbSet().Object);
        Db.SetupGet(c => c.Sessions).Returns(Sessions.BuildMockDbSet().Object);
        var notifications = Notifications.BuildMockDbSet();
        notifications.Setup(n => n.Add(It.IsAny<Notification>())).Callback<Notification>(Notifications.Add);
        Db.SetupGet(c => c.Notifications).Returns(notifications.Object);
        var nextNotificationId = 1L;
        Db.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()))
            .Callback(() =>
            {
                foreach (var n in Notifications.Where(x => x.Id == 0))
                {
                    n.Id = nextNotificationId++;
                }
            })
            .ReturnsAsync(1);
        Realtime.Setup(r => r.PushNotificationAsync(It.IsAny<long>(), It.IsAny<NotificationDto>(),
            It.IsAny<CancellationToken>())).Returns(Task.CompletedTask);
        Publisher = new Helix.Application.Common.Notifications.AppNotificationPublisher(
            Db.Object, Clock, Microsoft.Extensions.Logging.Abstractions.NullLogger<Helix.Application.Common.Notifications.AppNotificationPublisher>.Instance, Realtime.Object);
    }

    public Program AddProgram(ProgramStatus status = ProgramStatus.Active)
    {
        var program = new Program { Id = 1, Name = "Program", Status = status,
            StartDate = new(2026, 1, 1), EndDate = new(2027, 12, 31) };
        Programs.Add(program);
        return program;
    }

    public Course AddCourse(CourseStatus status = CourseStatus.Active, ProgramStatus programStatus = ProgramStatus.Active)
    {
        var program = AddProgram(programStatus);
        var course = new Course { Id = 2, Name = "Course", ProgramId = program.Id, Program = program, Status = status };
        Courses.Add(course);
        program.Courses.Add(course);
        return course;
    }

    public Class AddClass()
    {
        var course = AddCourse();
        var target = new Class
        {
            Id = 3, Name = "Class", CourseId = course.Id, Course = course, Status = ClassStatus.Upcoming,
            StartDate = new(2026, 10, 1), EndDate = new(2026, 12, 31),
            ScheduleSlots = [new(DayOfWeek.Tuesday, new(19, 0), new(20, 0))]
        };
        Classes.Add(target);
        course.Classes.Add(target);
        return target;
    }

    public Class AddOtherClass(ProgramStatus status = ProgramStatus.Active)
    {
        var other = new Class
        {
            Id = 20, Name = "Other class", MentorId = 9, Status = ClassStatus.Upcoming,
            Course = new Course { Status = CourseStatus.Active, Program = new Program { Status = status } },
            StartDate = new(2026, 10, 1), EndDate = new(2026, 12, 31),
            ScheduleSlots = [new(DayOfWeek.Tuesday, new(19, 0), new(20, 0))]
        };
        Classes.Add(other);
        return other;
    }

    public User AddMentor(UserRole role = UserRole.Mentor, UserStatus status = UserStatus.Active)
    {
        var mentor = new User { Id = 9, FullName = "Mentor", Role = role, Status = status };
        Users.Add(mentor);
        return mentor;
    }

    public Session AddSession(Class target, DateOnly date, SessionStatus status = SessionStatus.Upcoming, long mentorId = 4)
    {
        var session = new Session
        {
            Id = Sessions.Count + 10, ClassId = target.Id, Class = target, MentorId = mentorId,
            SessionDate = date, StartTime = new(19, 0), EndTime = new(20, 0), Status = status
        };
        Sessions.Add(session);
        target.Sessions.Add(session);
        return session;
    }

    public void SavedOnce() => Db.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
    public void NotSaved() => Db.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
}
