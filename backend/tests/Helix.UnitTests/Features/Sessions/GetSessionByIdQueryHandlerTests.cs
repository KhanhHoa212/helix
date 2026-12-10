using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Sessions.Queries.GetSessionById;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.UnitTests.TestSupport;
using Moq;

namespace Helix.UnitTests.Features.Sessions;

public class GetSessionByIdQueryHandlerTests
{
    [Fact]
    public async Task GetSessionById_WhenMentorIsAssigned_ReturnsSession()
    {
        // Arrange
        var fixture = CreateFixture(UserRole.Mentor, actorId: 2);
        var handler = fixture.CreateHandler();

        // Act
        var result = await handler.Handle(new GetSessionByIdQuery(100), CancellationToken.None);

        // Assert
        Assert.Equal(100, result.Id);
        Assert.Equal(2, result.MentorId);
    }

    [Fact]
    public async Task GetSessionById_WhenCoordinatorDoesNotOwnProgram_ReturnsSession()
    {
        // Arrange
        var fixture = CreateFixture(UserRole.Coordinator, actorId: 99);
        var handler = fixture.CreateHandler();

        // Act
        var result = await handler.Handle(new GetSessionByIdQuery(100), CancellationToken.None);

        // Assert
        Assert.Equal(100, result.Id);
    }

    [Fact]
    public async Task GetSessionById_WhenAdminIsActor_ReturnsSession()
    {
        // Arrange
        var fixture = CreateFixture(UserRole.Admin, actorId: 99);
        var handler = fixture.CreateHandler();

        // Act
        var result = await handler.Handle(new GetSessionByIdQuery(100), CancellationToken.None);

        // Assert
        Assert.Equal(100, result.Id);
    }

    [Fact]
    public async Task GetSessionById_WhenMentorIsNotAssigned_ThrowsForbiddenAccess()
    {
        // Arrange
        var fixture = CreateFixture(UserRole.Mentor, actorId: 3);
        var handler = fixture.CreateHandler();

        // Act
        var exception = await Record.ExceptionAsync(() =>
            handler.Handle(new GetSessionByIdQuery(100), CancellationToken.None));

        // Assert
        Assert.IsType<ForbiddenAccessException>(exception);
    }

    [Fact]
    public async Task GetSessionById_WhenSessionDoesNotExist_ThrowsNotFound()
    {
        // Arrange
        var fixture = CreateFixture(UserRole.Coordinator, actorId: 1);
        var handler = fixture.CreateHandler();

        // Act
        var exception = await Record.ExceptionAsync(() =>
            handler.Handle(new GetSessionByIdQuery(999), CancellationToken.None));

        // Assert
        Assert.IsType<NotFoundException>(exception);
    }

    [Fact]
    public async Task GetSessionById_WhenStudentIsEarlierThanJoinWindow_ReturnsMeetingLinkAndHidesPrivateFields()
    {
        // Arrange
        var fixture = CreateFixture(UserRole.Student, actorId: 3);
        fixture.Clock.SetupGet(item => item.UtcNow)
            .Returns(new DateTime(2026, 9, 15, 11, 44, 59, DateTimeKind.Utc));
        var handler = fixture.CreateHandler();

        // Act
        var result = await handler.Handle(new GetSessionByIdQuery(100), CancellationToken.None);

        // Assert
        Assert.Equal("https://meet.example.com/room", result.MeetingLink);
        Assert.True(result.HasMeetingLink);
        Assert.Null(result.RecordingLink);
        Assert.Null(result.Notes);
    }

    [Fact]
    public async Task GetSessionById_WhenStudentIsAtJoinWindow_ReturnsMeetingLink()
    {
        // Arrange
        var fixture = CreateFixture(UserRole.Student, actorId: 3);
        fixture.Clock.SetupGet(item => item.UtcNow)
            .Returns(new DateTime(2026, 9, 15, 11, 45, 0, DateTimeKind.Utc));
        var handler = fixture.CreateHandler();

        // Act
        var result = await handler.Handle(new GetSessionByIdQuery(100), CancellationToken.None);

        // Assert
        Assert.Equal("https://meet.example.com/room", result.MeetingLink);
        Assert.True(result.HasMeetingLink);
        Assert.Null(result.RecordingLink);
        Assert.Null(result.Notes);
    }

    [Fact]
    public async Task GetSessionById_WhenStudentIsNotActivelyEnrolled_ThrowsForbiddenAccess()
    {
        // Arrange
        var fixture = CreateFixture(UserRole.Student, actorId: 4);
        var handler = fixture.CreateHandler();

        // Act
        var exception = await Record.ExceptionAsync(() =>
            handler.Handle(new GetSessionByIdQuery(100), CancellationToken.None));

        // Assert
        Assert.IsType<ForbiddenAccessException>(exception);
    }

    private static Fixture CreateFixture(UserRole actorRole, long actorId)
    {
        var actor = new User
        {
            Id = actorId,
            Role = actorRole,
            Status = UserStatus.Active
        };
        var program = new Helix.Domain.Entities.Program
        {
            Id = 1,
            CoordinatorId = 1
        };
        var course = new Course
        {
            Id = 1,
            ProgramId = program.Id,
            Program = program
        };
        var classEntity = new Class
        {
            Id = 10,
            Name = "Class 10",
            CourseId = course.Id,
            Course = course,
            MentorId = 2
        };
        var session = new Session
        {
            Id = 100,
            ClassId = classEntity.Id,
            Class = classEntity,
            MentorId = 2,
            Mentor = new User { Id = 2, FullName = "Mentor A", Role = UserRole.Mentor },
            SessionDate = new DateOnly(2026, 9, 15),
            StartTime = new TimeOnly(19, 0),
            EndTime = new TimeOnly(20, 0),
            Status = SessionStatus.Upcoming,
            MeetingLink = "https://meet.example.com/room",
            RecordingLink = "https://video.example.com/recording",
            Notes = "Mentor-only notes"
        };
        var users = new List<User> { actor };
        var sessions = new List<Session> { session };

        var context = new Mock<IApplicationDbContext>();
        context.SetupGet(item => item.Users).Returns(MockDbSetFactory.Create(users).Object);
        context.SetupGet(item => item.Sessions).Returns(MockDbSetFactory.Create(sessions).Object);
        context.SetupGet(item => item.Enrollments).Returns(MockDbSetFactory.Create(new List<Enrollment>
        {
            new() { Id = 1, ClassId = classEntity.Id, StudentId = 3, Status = EnrollmentStatus.Active }
        }).Object);

        var currentUser = new Mock<ICurrentUserService>();
        currentUser.SetupGet(item => item.IsAuthenticated).Returns(true);
        currentUser.SetupGet(item => item.UserId).Returns(actorId.ToString());

        var clock = new Mock<IDateTimeService>();
        clock.SetupGet(item => item.UtcNow).Returns(new DateTime(2026, 9, 15, 11, 46, 0, DateTimeKind.Utc));

        return new Fixture(context, currentUser, clock);
    }

    private sealed record Fixture(
        Mock<IApplicationDbContext> Context,
        Mock<ICurrentUserService> CurrentUser,
        Mock<IDateTimeService> Clock)
    {
        public GetSessionByIdQueryHandler CreateHandler() => new(Context.Object, CurrentUser.Object, Clock.Object);
    }
}
