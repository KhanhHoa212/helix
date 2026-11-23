using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Sessions.Commands.ChangeSessionStatus;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.UnitTests.TestSupport;
using Microsoft.EntityFrameworkCore;
using Moq;

namespace Helix.UnitTests.Features.Sessions;

public class ChangeSessionStatusCommandHandlerTests
{
    [Fact]
    public async Task Complete_WhenActorIsAssignedMentor_MarksSessionDone()
    {
        // Arrange
        var fixture = CreateFixture(UserRole.Mentor, actorId: 2);
        var handler = fixture.CreateHandler();

        // Act
        var result = await handler.Handle(
            new ChangeSessionStatusCommand(fixture.Session.Id, SessionStatus.Done, fixture.Session.UpdatedAt),
            CancellationToken.None);

        // Assert
        Assert.Equal(SessionStatus.Done, result.Status);
        fixture.Context.Verify(context => context.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task Complete_BeforeScheduledEnd_ThrowsConflictWithoutSaving()
    {
        var fixture = CreateFixture(
            UserRole.Mentor,
            actorId: 2,
            now: new DateTime(2026, 9, 20, 12, 0, 0, DateTimeKind.Utc));

        var exception = await Record.ExceptionAsync(() => fixture.CreateHandler().Handle(
            new ChangeSessionStatusCommand(fixture.Session.Id, SessionStatus.Done, fixture.Session.UpdatedAt),
            CancellationToken.None));

        Assert.IsType<ConflictException>(exception);
        Assert.Equal(SessionStatus.Upcoming, fixture.Session.Status);
        fixture.Context.Verify(context => context.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Cancel_WhenProgramHasDifferentCoordinator_MarksSessionCancelled()
    {
        // Arrange
        var fixture = CreateFixture(UserRole.Coordinator, actorId: 99, now: new DateTime(2026, 9, 20, 11, 0, 0, DateTimeKind.Utc));
        var handler = fixture.CreateHandler();

        // Act
        var result = await handler.Handle(
            new ChangeSessionStatusCommand(fixture.Session.Id, SessionStatus.Cancelled, fixture.Session.UpdatedAt),
            CancellationToken.None);

        // Assert
        Assert.Equal(SessionStatus.Cancelled, result.Status);
    }

    [Fact]
    public async Task Complete_WhenActorIsCoordinator_ThrowsForbiddenAccess()
    {
        // Arrange
        var fixture = CreateFixture(UserRole.Coordinator, actorId: 1);
        var handler = fixture.CreateHandler();

        // Act
        var exception = await Record.ExceptionAsync(() => handler.Handle(
            new ChangeSessionStatusCommand(fixture.Session.Id, SessionStatus.Done, fixture.Session.UpdatedAt),
            CancellationToken.None));

        // Assert
        Assert.IsType<ForbiddenAccessException>(exception);
    }

    [Fact]
    public async Task ChangeStatus_WhenExpectedVersionIsStale_ThrowsConflict()
    {
        // Arrange
        var fixture = CreateFixture(UserRole.Mentor, actorId: 2);
        var handler = fixture.CreateHandler();

        // Act
        var exception = await Record.ExceptionAsync(() => handler.Handle(
            new ChangeSessionStatusCommand(fixture.Session.Id, SessionStatus.Done, fixture.Session.UpdatedAt.AddMinutes(-1)),
            CancellationToken.None));

        // Assert
        Assert.IsType<ConflictException>(exception);
        Assert.Equal(SessionStatus.Upcoming, fixture.Session.Status);
    }

    [Fact]
    public async Task ChangeStatus_WhenDatabaseDetectsStaleWrite_ThrowsConflict()
    {
        // Arrange
        var fixture = CreateFixture(UserRole.Mentor, actorId: 2);
        fixture.Context
            .Setup(context => context.SaveChangesAsync(It.IsAny<CancellationToken>()))
            .ThrowsAsync(new DbUpdateConcurrencyException("Stale write."));
        var handler = fixture.CreateHandler();

        // Act
        var exception = await Record.ExceptionAsync(() => handler.Handle(
            new ChangeSessionStatusCommand(
                fixture.Session.Id,
                SessionStatus.Done,
                fixture.Session.UpdatedAt),
            CancellationToken.None));

        // Assert
        Assert.IsType<ConflictException>(exception);
    }

    [Theory]
    [InlineData(-1, true)]
    [InlineData(0, false)]
    [InlineData(1, false)]
    public async Task Cancel_SessionStartBoundary_PreservesStartedSession(int seconds, bool allowed)
    {
        var f = CreateFixture(UserRole.Coordinator, 99, new DateTime(2026, 9, 20, 12, 0, 0, DateTimeKind.Utc).AddSeconds(seconds));
        var command = new ChangeSessionStatusCommand(f.Session.Id, SessionStatus.Cancelled, f.Session.UpdatedAt, "School closure");
        if (allowed)
        {
            f.Session.Assignments.Add(new Assignment { Id = 8 });
            await f.CreateHandler().Handle(command, default);
            Assert.Equal(SessionStatus.Cancelled, f.Session.Status);
            Assert.Single(f.Session.Assignments);
        }
        else
        {
            await Assert.ThrowsAsync<ConflictException>(() => f.CreateHandler().Handle(command, default));
            Assert.Equal(SessionStatus.Upcoming, f.Session.Status);
            f.Context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
        }
    }

    [Theory]
    [InlineData(null, false)]
    [InlineData("   ", false)]
    [InlineData("School closure", true)]
    public void Cancel_ReasonRequiredForAudit(string? reason, bool valid)
    {
        var result = new ChangeSessionStatusCommandValidator().Validate(new ChangeSessionStatusCommand(1, SessionStatus.Cancelled, DateTimeOffset.UtcNow, reason));
        Assert.Equal(valid, result.IsValid);
    }

    private static Fixture CreateFixture(
        UserRole actorRole,
        long actorId,
        DateTime? now = null)
    {
        var actor = new User { Id = actorId, Role = actorRole, Status = UserStatus.Active };
        var program = new Helix.Domain.Entities.Program { Id = 1, CoordinatorId = 1 };
        var course = new Course { Id = 1, ProgramId = 1, Program = program };
        var classEntity = new Class
        {
            Id = 1,
            Name = "Class A",
            CourseId = 1,
            Course = course,
            MentorId = 2
        };
        var session = new Session
        {
            Id = 1,
            ClassId = 1,
            Class = classEntity,
            MentorId = 2,
            Mentor = new User { Id = 2, FullName = "Mentor A", Role = UserRole.Mentor },
            SessionDate = new DateOnly(2026, 9, 20),
            StartTime = new TimeOnly(19, 0),
            EndTime = new TimeOnly(20, 0),
            Status = SessionStatus.Upcoming,
            UpdatedAt = new DateTimeOffset(2026, 9, 12, 0, 0, 0, TimeSpan.Zero)
        };

        var context = new Mock<IApplicationDbContext>();
        context.SetupGet(item => item.Users).Returns(MockDbSetFactory.Create(new List<User> { actor }).Object);
        context.SetupGet(item => item.Sessions).Returns(MockDbSetFactory.Create(new List<Session> { session }).Object);
        context.Setup(item => item.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);

        var currentUser = new Mock<ICurrentUserService>();
        currentUser.SetupGet(item => item.IsAuthenticated).Returns(true);
        currentUser.SetupGet(item => item.UserId).Returns(actorId.ToString());

        var clock = new Mock<IDateTimeService>();
        clock.SetupGet(item => item.UtcNow).Returns(
            now ?? new DateTime(2026, 9, 20, 14, 0, 0, DateTimeKind.Utc));

        Classes.AcademicTestData.Prepare(context);
        return new Fixture(context, currentUser, clock, session);
    }

    private sealed record Fixture(
        Mock<IApplicationDbContext> Context,
        Mock<ICurrentUserService> CurrentUser,
        Mock<IDateTimeService> Clock,
        Session Session)
    {
        public ChangeSessionStatusCommandHandler CreateHandler(IAppNotificationPublisher? publisher = null) =>
            new(Context.Object, CurrentUser.Object, Clock.Object, publisher ?? Mock.Of<IAppNotificationPublisher>());
    }

    [Fact]
    public async Task Handle_CoordinatorCancelsSession_EnqueuesSessionCancelledNotifications()
    {
        var fixture = CreateFixture(UserRole.Coordinator, 1, new DateTime(2026, 9, 15, 0, 0, 0, DateTimeKind.Utc));
        var publisher = new Mock<IAppNotificationPublisher>();
        var handler = fixture.CreateHandler(publisher.Object);

        var result = await handler.Handle(
            new ChangeSessionStatusCommand(1, SessionStatus.Cancelled, fixture.Session.UpdatedAt),
            CancellationToken.None);

        Assert.Equal(SessionStatus.Cancelled, result.Status);
        publisher.Verify(p => p.EnqueueMany(
            It.IsAny<IEnumerable<long>>(),
            NotificationType.SessionCancelled,
            "Hủy buổi học - Class A",
            It.Is<string>(c => c.Contains("19:00 - 20:00")),
            "/student/timetable"), Times.Once);
        publisher.Verify(p => p.Enqueue(
            2,
            NotificationType.SessionCancelled,
            "Hủy buổi học - Class A",
            It.Is<string>(c => c.Contains("19:00 - 20:00")),
            "/mentor/timetable"), Times.Once);
        publisher.Verify(p => p.DispatchQueuedRealtimeAsync(It.IsAny<CancellationToken>()), Times.Once);
    }
}
