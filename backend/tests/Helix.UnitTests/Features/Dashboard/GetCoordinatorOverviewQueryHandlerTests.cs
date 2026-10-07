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
        Assert.Empty(result.Preparation);
        Assert.Equal(0, result.PreparationClassesCount);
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
            new() { ClassId = 3, SessionDate = new(2026, 9, 17), Status = SessionStatus.Upcoming },
            new() { ClassId = 3, SessionDate = new(2026, 9, 17), Status = SessionStatus.Done },
            new() { ClassId = 3, SessionDate = new(2026, 9, 17), Status = SessionStatus.Cancelled },
            new() { ClassId = 3, SessionDate = new(2026, 9, 21), Status = SessionStatus.Upcoming }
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
            Course = new Course { Name = "English", Program = new() { Status = ProgramStatus.Active } },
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
    public async Task Handle_WithDraftProgramSetupGaps_SeparatesPreparationWithoutHidingSetupTotal()
    {
        // Arrange: both missing mentor and schedule are ordinary preparation in Draft.
        var (context, actor) = Context(UserRole.Coordinator);
        var draft = new Helix.Domain.Entities.Program { Id = 1, Name = "Draft plan", Status = ProgramStatus.Draft };
        var active = new Helix.Domain.Entities.Program { Id = 2, Name = "Live program", Status = ProgramStatus.Active };
        var draftCourse = new Course { Id = 1, Name = "Templates", Program = draft, ProgramId = draft.Id };
        var activeCourse = new Course { Id = 2, Name = "Delivery", Program = active, ProgramId = active.Id };
        var classes = Enumerable.Range(1, 6).Select(id => new Class
        {
            Id = id, Name = $"Template {id}", Course = draftCourse, Status = ClassStatus.Upcoming
        }).ToList();
        classes.Add(new Class { Id = 7, Name = "Live class", Course = activeCourse, Status = ClassStatus.InProgress });
        classes.Add(new Class { Id = 8, Name = "Archived template", Course = draftCourse, Status = ClassStatus.Archived });
        context.SetupGet(c => c.Classes).Returns(classes.BuildMockDbSet().Object);

        // Act
        var result = await new GetCoordinatorOverviewQueryHandler(context.Object, actor.Object, new FrozenClock())
            .Handle(new(), CancellationToken.None);

        // Assert: bounded rows must not be mistaken for the total count.
        Assert.Equal(7, result.ClassesNeedingSetupCount);
        Assert.Equal(6, result.PreparationClassesCount);
        Assert.Equal(3, result.Preparation.Count);
        Assert.All(result.Preparation, issue => Assert.Equal(ProgramStatus.Draft, issue.ProgramStatus));
        Assert.Equal(7, Assert.Single(result.Attention).ClassId);
        context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Handle_WhenProgramMovesFromDraftToActive_MovesSetupWorkToAttention()
    {
        var (context, actor) = Context(UserRole.Coordinator);
        var program = new Helix.Domain.Entities.Program { Name = "Plan", Status = ProgramStatus.Draft };
        var target = new Class { Id = 1, Name = "Class", Course = new Course { Program = program }, Status = ClassStatus.Upcoming };
        context.SetupGet(c => c.Classes).Returns(new List<Class> { target }.BuildMockDbSet().Object);
        var handler = new GetCoordinatorOverviewQueryHandler(context.Object, actor.Object, new FrozenClock());

        var draftResult = await handler.Handle(new(), CancellationToken.None);
        program.Status = ProgramStatus.Active;
        var activeResult = await handler.Handle(new(), CancellationToken.None);

        Assert.Empty(draftResult.Attention);
        Assert.Single(draftResult.Preparation);
        Assert.Single(activeResult.Attention);
        Assert.Empty(activeResult.Preparation);
        Assert.Equal(0, activeResult.PreparationClassesCount);
        Assert.Equal(draftResult.ClassesNeedingSetupCount, activeResult.ClassesNeedingSetupCount);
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
