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
        Assert.Equal(1, result.ScheduleConfigured);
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
        var page = await handler.Handle(new() { ProgramId = 1, CourseId = 1, PageSize = 1, PageNumber = 2 }, default);
        Assert.Equal(2, page.Classes.TotalCount);
        Assert.Equal(2, Assert.Single(page.Classes.Items).ClassId);
        var empty = await handler.Handle(new() { ProgramId = 999 }, default);
        Assert.Equal(0, empty.Capacity);
        Assert.Empty(empty.Classes.Items);
    }

    [Fact]
    public async Task Handle_WithNonCoordinator_RejectsReadOnlyMonitoring()
    {
        var (db, actor, _, _) = Fixture(UserRole.Mentor);
        await Assert.ThrowsAsync<ForbiddenAccessException>(() => new GetCoordinatorOperationsQueryHandler(db.Object, actor.Object, new FrozenClock()).Handle(new(), default));
    }

    [Theory]
    [InlineData(0, 20, 8)]
    [InlineData(1, 101, 8)]
    [InlineData(1, 20, 3)]
    public void Validate_WithInvalidPagingOrPeriod_RejectsRequest(int page, int size, int weeks) =>
        Assert.False(new GetCoordinatorOperationsQueryValidator().Validate(new GetCoordinatorOperationsQuery { PageNumber = page, PageSize = size, Weeks = weeks }).IsValid);

    private static (Mock<IApplicationDbContext>, Mock<ICurrentUserService>, List<Class>, List<Enrollment>) Fixture(UserRole role = UserRole.Coordinator)
    {
        var actor = new Mock<ICurrentUserService>();
        actor.SetupGet(u => u.IsAuthenticated).Returns(true);
        actor.SetupGet(u => u.UserId).Returns("7");
        var mentor = new User { Id = 8, FullName = "Mentor" };
        var active = new Helix.Domain.Entities.Program { Id = 1, Status = ProgramStatus.Active };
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
        db.SetupGet(c => c.Classes).Returns(classes.BuildMockDbSet().Object);
        db.SetupGet(c => c.Enrollments).Returns(seats.BuildMockDbSet().Object);
        db.SetupGet(c => c.Sessions).Returns(new List<Session>().BuildMockDbSet().Object);
        return (db, actor, classes, seats);
    }
}
