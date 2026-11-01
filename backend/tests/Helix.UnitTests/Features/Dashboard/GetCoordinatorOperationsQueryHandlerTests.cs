using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Dashboard.Queries.GetCoordinatorOperations;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.UnitTests.Common;
using MockQueryable.Moq;
using Moq;

namespace Helix.UnitTests.Features.Dashboard;

public class GetCoordinatorOperationsQueryHandlerTests
{
    [Fact]
    public async Task Handle_WithMixedLifecycle_ExcludesPreparationAndCountsPeopleSeparatelyFromSeats()
    {
        var (db, actor, classes, seats) = Fixture();
        var result = await new GetCoordinatorOperationsQueryHandler(db.Object, actor.Object, new FrozenClock()).Handle(new(), default);
        Assert.Equal(2, result.OperationalClasses);
        Assert.Equal(1, result.PreparationClasses);
        Assert.Equal(2, result.EnrollmentSeats);
        Assert.Equal(1, result.UniqueStudents);
        Assert.Equal(60, result.Capacity);
        Assert.Equal(1, result.MentorAssigned);
        Assert.Equal(0, result.ScheduleConfigured);
        Assert.Equal(2, result.WithoutSessions);
        Assert.Equal(2, result.Classes.TotalCount);
        Assert.Equal(1, Assert.Single(result.MentorLoad).EnrollmentSeats);
        db.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Handle_WithCourseScopeAndPagination_ReturnsOnlyRequestedServerPage()
    {
        var (db, actor, _, _) = Fixture();
        var handler = new GetCoordinatorOperationsQueryHandler(db.Object, actor.Object, new FrozenClock());
        // Default priority: InProgress missing setup (Class 2) comes before Upcoming missing setup (Class 1)
        var page = await handler.Handle(new() { ProgramId = 1, CourseId = 1, PageSize = 1, PageNumber = 2 }, default);
        Assert.Equal(2, page.Classes.TotalCount);
        Assert.Equal(1, Assert.Single(page.Classes.Items).ClassId);
        // Explicit sort by name
        var byName = await handler.Handle(new() { ProgramId = 1, CourseId = 1, PageSize = 1, PageNumber = 2, Sort = "name" }, default);
        Assert.Equal(2, Assert.Single(byName.Classes.Items).ClassId);
        var empty = await handler.Handle(new() { ProgramId = 999 }, default);
        Assert.Equal(0, empty.Capacity);
        Assert.Empty(empty.Classes.Items);
    }

    [Fact]
    public async Task Handle_PrioritizesInProgressMissingSetupOverUpcoming_AndUpcomingByStartDate()
    {
        var (db, actor, classes, _) = Fixture();
        // Setup 3 classes:
        // 1. InProgress missing setup
        classes[1].Status = ClassStatus.InProgress;
        classes[1].StartDate = new DateOnly(2026, 11, 10);
        // 2. Upcoming missing setup, starting soon
        classes[0].Status = ClassStatus.Upcoming;
        classes[0].StartDate = new DateOnly(2026, 11, 1);
        var handler = new GetCoordinatorOperationsQueryHandler(db.Object, actor.Object, new FrozenClock());
        var result = await handler.Handle(new() { ProgramId = 1 }, default);
        // InProgress missing setup (Class 2) comes first, then Upcoming starting soon (Class 1)
        Assert.Equal(2, result.Classes.Items[0].ClassId);
        Assert.Equal(1, result.Classes.Items[1].ClassId);
        Assert.False(result.Classes.Items[0].IsTeachingSetupComplete);
        Assert.False(result.Classes.Items[1].IsTeachingSetupComplete);
    }

    [Fact]
    public async Task Handle_EvaluatesTeachingSetupComplete_RequiresMentorPeriodAndValidSession()
    {
        var (db, actor, classes, _) = Fixture();
        classes[0].MentorId = 8;
        classes[0].StartDate = new DateOnly(2026, 10, 1);
        classes[0].EndDate = new DateOnly(2026, 12, 1);
        var session = new Session { Id = 10, ClassId = 1, Status = SessionStatus.Upcoming, SessionDate = new DateOnly(2026, 10, 5) };
        classes[0].Sessions.Add(session);
        db.SetupGet(c => c.Sessions).Returns(new List<Session> { session }.BuildMockDbSet().Object);

        var handler = new GetCoordinatorOperationsQueryHandler(db.Object, actor.Object, new FrozenClock());
        var result = await handler.Handle(new() { ProgramId = 1 }, default);
        var class1 = result.Classes.Items.Single(c => c.ClassId == 1);
        Assert.True(class1.IsTeachingSetupComplete);
        Assert.False(class1.MissingMentor);
        Assert.False(class1.MissingPeriod);
        Assert.False(class1.MissingSessions);
    }

    [Fact]
    public async Task Handle_MentorWithoutActiveEnrollment_PreservesAssignedClassesWithZeroSeats()
    {
        var (db, actor, classes, seats) = Fixture();
        // A class remains assigned to its mentor when all its enrollments are inactive.
        seats[0].Status = EnrollmentStatus.Transferred;
        var result = await new GetCoordinatorOperationsQueryHandler(db.Object, actor.Object, new FrozenClock()).Handle(new(), default);
        var mentor = Assert.Single(result.MentorLoad);
        Assert.Equal(8, mentor.MentorId);
        Assert.Equal(1, mentor.Classes);
        Assert.Equal(0, mentor.EnrollmentSeats);
        Assert.Equal(1, result.EnrollmentSeats);
        db.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Handle_NoAssignedMentors_ReturnsAnEmptyRanking()
    {
        var (db, actor, classes, _) = Fixture();
        classes[0].MentorId = null; classes[0].Mentor = null;
        var result = await new GetCoordinatorOperationsQueryHandler(db.Object, actor.Object, new FrozenClock()).Handle(new(), default);
        Assert.Empty(result.MentorLoad);
        Assert.Equal(0, result.MentorAssigned);
    }

    [Fact]
    public async Task Handle_WithNonCoordinator_RejectsReadOnlyMonitoring()
    {
        var (db, actor, _, _) = Fixture(UserRole.Mentor);
        await Assert.ThrowsAsync<ForbiddenAccessException>(() => new GetCoordinatorOperationsQueryHandler(db.Object, actor.Object, new FrozenClock()).Handle(new(), default));
    }

    [Theory]
    [InlineData("All")]
    [InlineData("InProgressMissingSetup")]
    [InlineData("UpcomingMissingSetup")]
    [InlineData("MissingSetup")]
    [InlineData("InProgress")]
    [InlineData("Upcoming")]
    public void Filters_ScreenAndExport_AcceptTheSameOperationsContract(string problem)
    {
        Assert.True(new GetCoordinatorOperationsQueryValidator().Validate(new GetCoordinatorOperationsQuery { Problem = problem, Sort = "priority" }).IsValid);
        Assert.True(new Helix.Application.Features.Dashboard.Reports.CreateMonitoringReportValidator().Validate(new Helix.Application.Features.Dashboard.Reports.CreateMonitoringReportCommand { View = "operations", Problem = problem, Sort = "priority" }).IsValid);
    }
    [Fact]
    public async Task Handle_ResultFilter_LeavesScopeCountsStableAndDeduplicatesSetupGaps()
    {
        var (db, actor, _, _) = Fixture();
        var h = new GetCoordinatorOperationsQueryHandler(db.Object, actor.Object, new FrozenClock());
        var all = await h.Handle(new(), default);
        var filtered = await h.Handle(new() { Problem = "MissingMentor", PageSize = 1 }, default);
        Assert.Equal(1, filtered.OperationalClasses);
        Assert.Equal(2, filtered.AttentionCounts["All"]);
        Assert.Equal(2, filtered.AttentionCounts["MissingSetup"]);
        Assert.Equal(all.AttentionCounts, filtered.AttentionCounts);
        Assert.True(filtered.AttentionCounts["MissingSetup"] < filtered.AttentionCounts["MissingMentor"] + filtered.AttentionCounts["NoSessions"]);
    }

    [Theory]
    [InlineData(0, 20, 8)]
    [InlineData(1, 101, 8)]
    [InlineData(1, 20, 3)]
    public void Validate_WithInvalidPagingOrPeriod_RejectsRequest(int page, int size, int weeks) =>
        Assert.False(new GetCoordinatorOperationsQueryValidator().Validate(new GetCoordinatorOperationsQuery { PageNumber = page, PageSize = size, Weeks = weeks }).IsValid);

    [Fact]
    public async Task Handle_ProgressDoesNotChangeStoredStatus_AndUsesVietnamSessionStart()
    {
        var (db, actor, classes, _) = Fixture();
        classes[0].Sessions.Add(new() { Id = 91, ClassId = 1, SessionDate = new(2026, 9, 16), StartTime = new(19, 0), EndTime = new(20, 0) });
        var value = await new GetCoordinatorOperationsQueryHandler(db.Object, actor.Object, new FrozenClock()).Handle(new(), default);
        var row = value.Classes.Items.Single(c => c.ClassId == 1);
        Assert.Equal(ClassStatus.Upcoming, row.Status); Assert.Equal("Started", row.DeliveryState); Assert.True(row.StatusNeedsReview);
        Assert.Equal(ClassStatus.Upcoming, classes[0].Status);
        db.Verify(x => x.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }
    [Fact]
    public async Task Handle_ParentPeriodMissing_IsNotCompleteSetup()
    {
        var (db, actor, classes, _) = Fixture();
        classes[0].StartDate = new(2026, 9, 1); classes[0].EndDate = new(2026, 12, 1); classes[0].Course.Program.StartDate = null;
        classes[0].Sessions.Add(new() { Id = 92, ClassId = 1, SessionDate = new(2026, 10, 1) });
        var row = (await new GetCoordinatorOperationsQueryHandler(db.Object, actor.Object, new FrozenClock()).Handle(new(), default)).Classes.Items.Single(c => c.ClassId == 1);
        Assert.False(row.IsTeachingSetupComplete); Assert.True(row.MissingPeriod); Assert.Equal("ProgramMissing", row.PeriodIssue);
    }

    private static (Mock<IApplicationDbContext>, Mock<ICurrentUserService>, List<Class>, List<Enrollment>) Fixture(UserRole role = UserRole.Coordinator)
    {
        var actor = new Mock<ICurrentUserService>();
        actor.SetupGet(u => u.IsAuthenticated).Returns(true);
        actor.SetupGet(u => u.UserId).Returns("7");
        var mentor = new User { Id = 8, FullName = "Mentor", Role = UserRole.Mentor, Status = UserStatus.Active };
        var active = new Helix.Domain.Entities.Program { Id = 1, Status = ProgramStatus.Active, StartDate = new(2026, 1, 1), EndDate = new(2026, 12, 31) };
        var draft = new Helix.Domain.Entities.Program { Id = 2, Status = ProgramStatus.Draft };
        var completed = new Helix.Domain.Entities.Program { Id = 3, Status = ProgramStatus.Completed };
        var course = new Course { Id = 1, ProgramId = 1, Program = active };
        var classes = new List<Class>
        {
            new() { Id = 1, Name = "A", CourseId = 1, Course = course, MentorId = 8, Mentor = mentor, ScheduleSlots = [new(DayOfWeek.Monday, new(19, 0), new(20, 0))] },
            new() { Id = 2, Name = "B", CourseId = 1, Course = course, Status = ClassStatus.InProgress },
            new() { Id = 3, Course = new Course { Program = draft } },
            new() { Id = 4, Course = new Course { Program = completed } },
            new() { Id = 5, Course = new Course { Program = active, Status = CourseStatus.Archived } },
            new() { Id = 6, Course = course, Status = ClassStatus.Completed }
        };
        var seats = new List<Enrollment> { new() { ClassId = 1, Class = classes[0], StudentId = 12 }, new() { ClassId = 2, Class = classes[1], StudentId = 12 } };
        foreach (var seat in seats) seat.Class.Enrollments.Add(seat);
        var db = new Mock<IApplicationDbContext>();
        db.SetupGet(c => c.Users).Returns(new List<User> { new() { Id = 7, Role = role, Status = UserStatus.Active } }.BuildMockDbSet().Object);
        db.SetupGet(c => c.Courses).Returns(new List<Course> { course }.BuildMockDbSet().Object);
        db.SetupGet(c => c.Classes).Returns(classes.BuildMockDbSet().Object);
        db.SetupGet(c => c.Enrollments).Returns(seats.BuildMockDbSet().Object);
        db.SetupGet(c => c.Sessions).Returns(new List<Session>().BuildMockDbSet().Object);
        return (db, actor, classes, seats);
    }
}
