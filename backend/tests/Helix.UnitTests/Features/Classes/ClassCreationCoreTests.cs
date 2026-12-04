using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Classes.Common;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MockQueryable.Moq;
using Moq;

namespace Helix.UnitTests.Features.Classes;

using Program = Helix.Domain.Entities.Program;

public class ClassCreationCoreTests
{
    private static readonly IReadOnlyList<ClassScheduleSlot> Slots =
        [new(DayOfWeek.Monday, new TimeOnly(19, 0), new TimeOnly(21, 0))];

    private static Course NewCourse() => new()
    {
        Id = 1, Name = "English A1", ProgramId = 10, Status = CourseStatus.Active,
        Program = new Program { Id = 10, Name = "Hope", Status = ProgramStatus.Active, StartDate = new(2026, 9, 1), EndDate = new(2027, 12, 31) }
    };

    private static User NewMentor() => new() { Id = 7, FullName = "Lan Nguyễn", Role = UserRole.Mentor, Status = UserStatus.Active };

    private static Mock<IApplicationDbContext> Context(List<Class> classes)
    {
        var context = Helix.UnitTests.TestSupport.MockDbSetFactory.CreateContext();
        context.SetupGet(c => c.Courses).Returns(new List<Course> { NewCourse() }.BuildMockDbSet().Object);
        context.SetupGet(c => c.Users).Returns(new List<User> { NewMentor() }.BuildMockDbSet().Object);
        var classSet = classes.BuildMockDbSet();
        classSet.Setup(s => s.Add(It.IsAny<Class>())).Callback<Class>(item => { item.Id = 55; classes.Add(item); });
        context.SetupGet(c => c.Classes).Returns(classSet.Object);
        context.SetupGet(c => c.Sessions).Returns(new List<Session>().BuildMockDbSet().Object);
        context.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);
        return context;
    }

    private static NewClassInput Input(long? mentorId = 7) => new(1, "Class A1", 25, new DateOnly(2026, 12, 1),
        new DateOnly(2027, 2, 28), null, mentorId, Slots);

    [Fact]
    public async Task CreateAsync_WithMentor_ReturnsCourseAndMentorWithoutAttachingThem()
    {
        var context = Context([]);
        var publisher = new Mock<IAppNotificationPublisher>();

        var result = await ClassCreationCore.CreateAsync(context.Object, publisher.Object, Input(), default);

        Assert.NotNull(result.Course.Program);
        Assert.NotNull(result.Mentor);
        Assert.Equal("Lan Nguyễn", result.Mentor!.FullName);
        Assert.Null(result.Entity.Course);
        Assert.Null(result.Entity.Mentor);
        Assert.Equal("T2 (19:00 - 21:00)", result.Entity.SchedulePattern);
        publisher.Verify(p => p.Enqueue(7, NotificationType.MentorAssigned, It.IsAny<string>(), It.IsAny<string?>(), It.IsAny<string?>()), Times.Once);
    }

    [Fact]
    public async Task CreateAsync_DoesNotDispatchRealtime()
    {
        var context = Context([]);
        var publisher = new Mock<IAppNotificationPublisher>();

        await ClassCreationCore.CreateAsync(context.Object, publisher.Object, Input(), default);

        publisher.Verify(p => p.DispatchQueuedRealtimeAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task CreateAsync_WithoutMentor_EnqueuesNothingAndReturnsNoMentor()
    {
        var context = Context([]);
        var publisher = new Mock<IAppNotificationPublisher>();

        var result = await ClassCreationCore.CreateAsync(context.Object, publisher.Object, Input(null), default);

        Assert.Null(result.Mentor);
        publisher.Verify(p => p.Enqueue(It.IsAny<long>(), It.IsAny<NotificationType>(), It.IsAny<string>(), It.IsAny<string?>(), It.IsAny<string?>()), Times.Never);
    }

    [Fact]
    public async Task GenerateAsync_ForNewClass_DoesNotAttachParentGraph()
    {
        var sessionSet = new List<Session>().BuildMockDbSet();
        var added = new List<Session>();
        sessionSet.Setup(s => s.AddRange(It.IsAny<IEnumerable<Session>>())).Callback<IEnumerable<Session>>(added.AddRange);
        var context = Context([]);
        context.SetupGet(c => c.Sessions).Returns(sessionSet.Object);
        var item = new Class
        {
            Id = 55, CourseId = 1, Name = "Class A1", MentorId = 7, Status = ClassStatus.Upcoming, Capacity = 25,
            StartDate = new DateOnly(2026, 12, 1), EndDate = new DateOnly(2026, 12, 14),
            ScheduleSlots = Slots.ToList()
        };

        var sessions = await ClassSessionGenerationCore.GenerateAsync(
            context.Object, AcademicTestData.Clock, item, NewCourse(), NewMentor(), null, null, default);

        Assert.Equal(2, sessions.Count);
        Assert.All(sessions, s => Assert.Equal(55, s.ClassId));
        Assert.Equal(sessions, added);
        Assert.Null(item.Course);
        Assert.Null(item.Mentor);
    }
}
