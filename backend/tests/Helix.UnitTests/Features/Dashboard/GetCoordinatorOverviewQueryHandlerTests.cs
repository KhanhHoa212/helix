using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Dashboard.Queries.GetCoordinatorOverview;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.UnitTests.Common;
using MockQueryable.Moq;
using Moq;

namespace Helix.UnitTests.Features.Dashboard;

public class GetCoordinatorOverviewQueryHandlerTests
{
    [Fact]
    public async Task Handle_WithEmptySystem_ReturnsZeroCountsAndSevenRealCalendarDays()
    {
        var (context, actor) = Context(UserRole.Coordinator);
        var result = await new GetCoordinatorOverviewQueryHandler(context.Object, actor.Object, new FrozenClock())
            .Handle(new(), CancellationToken.None);
        Assert.Equal(0, result.ActiveProgramsCount);
        Assert.Equal(0, result.ClassesNeedingSetupCount);
        Assert.Equal(0, result.SessionsThisWeek);
        Assert.Equal(0, result.ActiveEnrollmentSeats);
        Assert.Equal(new DateOnly(2026, 9, 14), result.WeekStart);
        Assert.Equal(new DateOnly(2026, 9, 20), result.WeekEnd);
        Assert.Equal(7, result.WeeklyActivity.Count);
        Assert.Empty(result.Programs);
        Assert.Empty(result.Attention);
    }

    [Fact]
    public async Task Handle_WithOverlappingSetupIssues_CountsClassesOnceAndExcludesHistoricalClasses()
    {
        var (context, actor) = Context(UserRole.Coordinator);
        var program = new Helix.Domain.Entities.Program { Id = 1, Name = "Hope", Status = ProgramStatus.Active };
        var course = new Course { Id = 2, Program = program, ProgramId = 1, Name = "English" };
        var target = new Class { Id = 3, Course = course, CourseId = 2, Name = "ELE-01", Status = ClassStatus.Upcoming, Capacity = 30 };
        var completed = new Class { Id = 4, Course = course, CourseId = 2, Name = "History", Status = ClassStatus.Completed };
        program.Courses.Add(course);
        course.Classes.Add(target);
        var enrollment = new Enrollment { Id = 1, Class = target, ClassId = 3, StudentId = 42, Status = EnrollmentStatus.Active };
        target.Enrollments.Add(enrollment);
        var sessions = new List<Session>
        {
            new() { SessionDate = new(2026, 9, 17), Status = SessionStatus.Upcoming },
            new() { SessionDate = new(2026, 9, 17), Status = SessionStatus.Done },
            new() { SessionDate = new(2026, 9, 17), Status = SessionStatus.Cancelled },
            new() { SessionDate = new(2026, 9, 21), Status = SessionStatus.Upcoming }
        };
        context.SetupGet(c => c.Programs).Returns(new List<Helix.Domain.Entities.Program> { program }.BuildMockDbSet().Object);
        context.SetupGet(c => c.Classes).Returns(new List<Class> { target, completed }.BuildMockDbSet().Object);
        context.SetupGet(c => c.Enrollments).Returns(new List<Enrollment> { enrollment }.BuildMockDbSet().Object);
        context.SetupGet(c => c.Sessions).Returns(sessions.BuildMockDbSet().Object);
        var result = await new GetCoordinatorOverviewQueryHandler(context.Object, actor.Object, new FrozenClock())
            .Handle(new(), CancellationToken.None);
        Assert.Equal(1, result.OperationalClassesCount);
        Assert.Equal(1, result.ClassesNeedingSetupCount);
        var issue = Assert.Single(result.Attention);
        Assert.True(issue.MissingMentor && issue.MissingPeriod && issue.MissingSchedule);
        Assert.Equal(2, result.SessionsThisWeek);
        Assert.Equal(2, result.SessionsToday);
        Assert.Equal(1, result.ActiveEnrollmentSeats);
        Assert.Equal(1, Assert.Single(result.EnrollmentByProgram).Seats);
        Assert.Equal(30, Assert.Single(result.Programs).Capacity);
        context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Handle_WithStructuredScheduleWithoutLegacyText_DoesNotReportMissingSchedule()
    {
        // Arrange: current writers normalize empty slots to null; legacy rows may lack text.
        var (context, actor) = Context(UserRole.Coordinator);
        var target = new Class
        {
            Id = 3,
            Course = new Course { Name = "English" },
            Status = ClassStatus.Upcoming,
            MentorId = 7,
            StartDate = new(2026, 9, 17),
            EndDate = new(2026, 12, 31),
            ScheduleSlots = [new(DayOfWeek.Monday, new(19, 0), new(20, 0))]
        };
        context.SetupGet(c => c.Classes).Returns(new List<Class> { target }.BuildMockDbSet().Object);

        // Act
        var result = await new GetCoordinatorOverviewQueryHandler(context.Object, actor.Object, new FrozenClock())
            .Handle(new(), CancellationToken.None);

        // Assert
        Assert.Equal(0, result.ClassesNeedingSetupCount);
        Assert.Empty(result.Attention);
    }

    [Fact]
    public async Task Handle_WithMentorActor_RejectsCoordinatorOverview()
    {
        var (context, actor) = Context(UserRole.Mentor);
        await Assert.ThrowsAsync<ForbiddenAccessException>(() =>
            new GetCoordinatorOverviewQueryHandler(context.Object, actor.Object, new FrozenClock())
                .Handle(new(), CancellationToken.None));
    }

    private static (Mock<IApplicationDbContext>, Mock<ICurrentUserService>) Context(UserRole role)
    {
        var context = new Mock<IApplicationDbContext>();
        context.SetupGet(c => c.Users).Returns(new List<User> { new() { Id = 7, Role = role, Status = UserStatus.Active } }.BuildMockDbSet().Object);
        context.SetupGet(c => c.Programs).Returns(new List<Helix.Domain.Entities.Program>().BuildMockDbSet().Object);
        context.SetupGet(c => c.Classes).Returns(new List<Class>().BuildMockDbSet().Object);
        context.SetupGet(c => c.Sessions).Returns(new List<Session>().BuildMockDbSet().Object);
        context.SetupGet(c => c.Enrollments).Returns(new List<Enrollment>().BuildMockDbSet().Object);
        var actor = new Mock<ICurrentUserService>();
        actor.SetupGet(c => c.IsAuthenticated).Returns(true);
        actor.SetupGet(c => c.UserId).Returns("7");
        return (context, actor);
    }
}
