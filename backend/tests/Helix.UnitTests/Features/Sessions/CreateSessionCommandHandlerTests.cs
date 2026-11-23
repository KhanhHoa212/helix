using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Sessions.Commands.CreateSession;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.UnitTests.TestSupport;
using Microsoft.EntityFrameworkCore;
using Moq;

namespace Helix.UnitTests.Features.Sessions;

public class CreateSessionCommandHandlerTests
{
    [Theory]
    [InlineData(true, false, false)]
    [InlineData(false, true, false)]
    [InlineData(true, true, false)]
    [InlineData(false, false, true)]
    public async Task CreateSession_OccupiedTime_OnlyAllowsAnotherClassAndAnotherMentor(bool sameClass, bool sameMentor, bool allowed)
    {
        var fixture = CreateFixture();
        var group = sameClass ? fixture.TargetClass : CreateClass(20, 3, 1);
        var existing = ExistingSession(group, new(19, 0), new(20, 0));
        existing.MentorId = sameMentor ? fixture.Mentor.Id : 3;
        fixture.Sessions.Add(existing);
        if (allowed)
        {
            var result = await fixture.CreateHandler().Handle(ValidCommand(), default);
            Assert.Equal(fixture.TargetClass.Id, result.ClassId);
            Assert.Equal(2, fixture.Sessions.Count);
        }
        else
        {
            await Assert.ThrowsAsync<ConflictException>(() => fixture.CreateHandler().Handle(ValidCommand(), default));
            Assert.Single(fixture.Sessions);
            fixture.Context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
        }
    }

    [Theory]
    [InlineData(ProgramStatus.Completed)]
    [InlineData(ProgramStatus.Archived)]
    public async Task CreateSession_ClosedParentProgram_RejectsNewDelivery(ProgramStatus status)
    {
        var fixture = CreateFixture();
        fixture.TargetClass.Course.Program.Status = status;
        await Assert.ThrowsAsync<ConflictException>(() => fixture.CreateHandler().Handle(ValidCommand(), default));
        Assert.Empty(fixture.Sessions);
        fixture.Context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task CreateSession_WithValidCoordinatorAndSchedule_CreatesUpcomingSession()
    {
        // Arrange
        var fixture = CreateFixture();
        var handler = fixture.CreateHandler();

        // Act
        var result = await handler.Handle(ValidCommand(), CancellationToken.None);

        // Assert
        Assert.Equal(SessionStatus.Upcoming, result.Status);
        Assert.Equal(fixture.TargetClass.Id, result.ClassId);
        Assert.Single(fixture.Sessions);
        fixture.Context.Verify(context => context.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task CreateSession_WhenActorIsAdmin_CreatesSession()
    {
        // Arrange
        var fixture = CreateFixture(actorRole: UserRole.Admin);
        var handler = fixture.CreateHandler();

        // Act
        var result = await handler.Handle(ValidCommand(), CancellationToken.None);

        // Assert
        Assert.NotNull(result);
        Assert.Equal(fixture.TargetClass.Id, result.ClassId);
        Assert.Single(fixture.Sessions);
        fixture.Context.Verify(context => context.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task CreateSession_WhenActorIsMentor_ThrowsForbiddenAccess()
    {
        // Arrange
        var fixture = CreateFixture(actorRole: UserRole.Mentor);
        var handler = fixture.CreateHandler();

        // Act
        var exception = await Record.ExceptionAsync(() =>
            handler.Handle(ValidCommand(), CancellationToken.None));

        // Assert
        Assert.IsType<ForbiddenAccessException>(exception);
        Assert.Empty(fixture.Sessions);
    }

    [Fact]
    public async Task CreateSession_WhenProgramHasDifferentCoordinator_CreatesSession()
    {
        // Arrange
        var fixture = CreateFixture(programCoordinatorId: 999);
        var handler = fixture.CreateHandler();

        // Act
        var result = await handler.Handle(ValidCommand(), CancellationToken.None);

        // Assert
        Assert.Equal(fixture.TargetClass.Id, result.ClassId);
        Assert.Single(fixture.Sessions);
    }

    [Fact]
    public async Task CreateSession_WhenSelectedMentorDoesNotExist_ThrowsConflict()
    {
        // Arrange
        var fixture = CreateFixture();
        var handler = fixture.CreateHandler();
        var command = ValidCommand() with { MentorId = 999 };

        // Act
        var exception = await Record.ExceptionAsync(() =>
            handler.Handle(command, CancellationToken.None));

        // Assert
        Assert.IsType<ConflictException>(exception);
        Assert.Empty(fixture.Sessions);
    }

    [Fact]
    public async Task CreateSession_WhenClassHasNoDefaultMentor_UsesCoordinatorSelection()
    {
        // Arrange
        var fixture = CreateFixture(hasMentor: false);
        var handler = fixture.CreateHandler();

        // Act
        var result = await handler.Handle(ValidCommand(), CancellationToken.None);

        // Assert
        Assert.Equal(fixture.Mentor.Id, result.MentorId);
        Assert.Equal(fixture.Mentor.Id, fixture.Sessions.Single().MentorId);
    }

    [Fact]
    public async Task CreateSession_OutsideClassDateRange_ThrowsConflict()
    {
        // Arrange
        var fixture = CreateFixture();
        var handler = fixture.CreateHandler();
        var command = ValidCommand() with { SessionDate = new DateOnly(2027, 1, 1) };

        // Act
        var exception = await Record.ExceptionAsync(() =>
            handler.Handle(command, CancellationToken.None));

        // Assert
        Assert.IsType<ConflictException>(exception);
        Assert.Empty(fixture.Sessions);
    }

    [Fact]
    public async Task CreateSession_WhenSameClassOverlaps_ThrowsConflict()
    {
        // Arrange
        var fixture = CreateFixture();
        fixture.Sessions.Add(ExistingSession(fixture.TargetClass, new TimeOnly(18, 30), new TimeOnly(19, 30)));
        var handler = fixture.CreateHandler();

        // Act
        var exception = await Record.ExceptionAsync(() =>
            handler.Handle(ValidCommand(), CancellationToken.None));

        // Assert
        Assert.IsType<ConflictException>(exception);
        Assert.Single(fixture.Sessions);
    }

    [Fact]
    public async Task CreateSession_WhenSameMentorInAnotherClassOverlaps_ThrowsConflict()
    {
        // Arrange
        var fixture = CreateFixture();
        var otherClass = CreateClass(20, fixture.Mentor.Id, fixture.Coordinator.Id);
        fixture.Sessions.Add(ExistingSession(otherClass, new TimeOnly(19, 30), new TimeOnly(20, 30)));
        var handler = fixture.CreateHandler();

        // Act
        var exception = await Record.ExceptionAsync(() =>
            handler.Handle(ValidCommand(), CancellationToken.None));

        // Assert
        Assert.IsType<ConflictException>(exception);
        Assert.Single(fixture.Sessions);
    }

    [Fact]
    public async Task CreateSession_WhenDifferentMentorInAnotherClassOverlaps_CreatesSession()
    {
        // Arrange
        var fixture = CreateFixture();
        var otherClass = CreateClass(20, 3, fixture.Coordinator.Id);
        fixture.Sessions.Add(ExistingSession(otherClass, new TimeOnly(19, 30), new TimeOnly(20, 30)));
        var handler = fixture.CreateHandler();

        // Act
        var result = await handler.Handle(ValidCommand(), CancellationToken.None);

        // Assert
        Assert.Equal(fixture.TargetClass.Id, result.ClassId);
        Assert.Equal(2, fixture.Sessions.Count);
    }

    [Fact]
    public async Task CreateSession_WhenOverlappingSessionIsCancelled_CreatesSession()
    {
        // Arrange
        var fixture = CreateFixture();
        fixture.Sessions.Add(ExistingSession(
            fixture.TargetClass,
            new TimeOnly(19, 30),
            new TimeOnly(20, 30),
            SessionStatus.Cancelled));
        var handler = fixture.CreateHandler();

        // Act
        var result = await handler.Handle(ValidCommand(), CancellationToken.None);

        // Assert
        Assert.Equal(SessionStatus.Upcoming, result.Status);
        Assert.Equal(2, fixture.Sessions.Count);
    }

    [Fact]
    public async Task CreateSession_WhenDatabaseFailureIsNotClassified_DoesNotReportScheduleConflict()
    {
        // Arrange
        var fixture = CreateFixture();
        fixture.Context
            .Setup(context => context.SaveChangesAsync(It.IsAny<CancellationToken>()))
            .ThrowsAsync(new DbUpdateException("Database unavailable."));
        var handler = fixture.CreateHandler();

        // Act
        var exception = await Record.ExceptionAsync(() =>
            handler.Handle(ValidCommand(), CancellationToken.None));

        // Assert
        Assert.IsType<DbUpdateException>(exception);
    }

    private static Fixture CreateFixture(
        UserRole actorRole = UserRole.Coordinator,
        long programCoordinatorId = 1,
        bool hasMentor = true)
    {
        var coordinator = new User
        {
            Id = 1,
            Role = actorRole,
            Status = UserStatus.Active
        };
        var mentor = new User
        {
            Id = 2,
            Role = UserRole.Mentor,
            Status = UserStatus.Active
        };
        var targetClass = CreateClass(10, hasMentor ? mentor.Id : null, programCoordinatorId);
        var users = new List<User> { coordinator, mentor };
        var classes = new List<Class> { targetClass };
        var sessions = new List<Session>();

        var context = Helix.UnitTests.TestSupport.MockDbSetFactory.CreateContext();
        context.SetupGet(item => item.Users).Returns(MockDbSetFactory.Create(users).Object);
        context.SetupGet(item => item.Classes).Returns(MockDbSetFactory.Create(classes).Object);
        context.SetupGet(item => item.Sessions).Returns(MockDbSetFactory.Create(sessions).Object);
        context.Setup(item => item.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);

        var currentUser = new Mock<ICurrentUserService>();
        currentUser.SetupGet(item => item.IsAuthenticated).Returns(true);
        currentUser.SetupGet(item => item.UserId).Returns(coordinator.Id.ToString());

        return new Fixture(context, currentUser, coordinator, mentor, targetClass, sessions);
    }

    private static Class CreateClass(long id, long? mentorId, long coordinatorId)
    {
        var program = new Helix.Domain.Entities.Program
        {
            Id = id,
            CoordinatorId = coordinatorId
        };
        var course = new Course
        {
            Id = id,
            Program = program,
            ProgramId = program.Id
        };

        return new Class
        {
            Id = id,
            Name = $"Class {id}",
            MentorId = mentorId,
            Course = course,
            CourseId = course.Id,
            StartDate = new DateOnly(2026, 9, 1),
            EndDate = new DateOnly(2026, 12, 31),
            Status = ClassStatus.InProgress
        };
    }

    private static Session ExistingSession(
        Class classEntity,
        TimeOnly start,
        TimeOnly end,
        SessionStatus status = SessionStatus.Upcoming) => new()
        {
            Id = 50,
            ClassId = classEntity.Id,
            Class = classEntity,
            MentorId = classEntity.MentorId ?? 3,
            SessionDate = new DateOnly(2026, 9, 15),
            StartTime = start,
            EndTime = end,
            Status = status
        };

    private static CreateSessionCommand ValidCommand() => new(
        10,
        2,
        new DateOnly(2026, 9, 15),
        new TimeOnly(19, 0),
        new TimeOnly(20, 0),
        "https://meet.example.com/room",
        "Lesson 1");

    [Theory]
    [InlineData(-1, true)]
    [InlineData(0, false)]
    [InlineData(1, false)]
    public async Task CreateSession_StartBoundary_OnlyAllowsFutureSlots(int seconds, bool allowed)
    {
        var f = CreateFixture();
        var now = new DateTime(2026, 9, 15, 12, 0, 0, DateTimeKind.Utc).AddSeconds(seconds);
        if (allowed) Assert.Equal(SessionStatus.Upcoming, (await f.CreateHandler(now).Handle(ValidCommand(), default)).Status);
        else
        {
            await Assert.ThrowsAsync<ConflictException>(() => f.CreateHandler(now).Handle(ValidCommand(), default));
            Assert.Empty(f.Sessions);
            f.Context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
        }
    }

    private sealed record Fixture(
        Mock<IApplicationDbContext> Context,
        Mock<ICurrentUserService> CurrentUser,
        User Coordinator,
        User Mentor,
        Class TargetClass,
        IList<Session> Sessions)
    {
        public CreateSessionCommandHandler CreateHandler(DateTime? now = null)
        {
            Classes.AcademicTestData.Prepare(Context);
            var clock = now.HasValue ? Mock.Of<IDateTimeService>(c => c.UtcNow == now.Value) : Classes.AcademicTestData.Clock;
            return new(Context.Object, CurrentUser.Object, clock);
        }
    }
}
