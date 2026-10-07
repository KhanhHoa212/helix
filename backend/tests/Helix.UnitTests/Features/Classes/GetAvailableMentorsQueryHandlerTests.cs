using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.Classes.Queries.GetAvailableMentors;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MockQueryable.Moq;
using Moq;

namespace Helix.UnitTests.Features.Classes;

public class GetAvailableMentorsQueryHandlerTests
{
    [Fact]
    public async Task Handle_WithoutClassContext_ReturnsAllActiveMentorsAsAvailable()
    {
        // Arrange
        var mentors = new List<User>
        {
            new()
            {
                Id = 10,
                FullName = "Active Mentor",
                Email = "mentor@helix.test",
                Role = UserRole.Mentor,
                Status = UserStatus.Active,
            },
            new()
            {
                Id = 11,
                FullName = "Inactive Mentor",
                Email = "inactive@helix.test",
                Role = UserRole.Mentor,
                Status = UserStatus.Inactive,
            },
        };
        var context = new Mock<IApplicationDbContext>();
        context.Setup(item => item.Users).Returns(mentors.BuildMockDbSet().Object);
        context.Setup(item => item.Classes).Returns(new List<Class>().BuildMockDbSet().Object);
        context.Setup(item => item.Sessions).Returns(new List<Session>().BuildMockDbSet().Object);
        AcademicTestData.Prepare(context);
        var handler = new GetAvailableMentorsQueryHandler(context.Object);

        // Act
        var result = await handler.Handle(new GetAvailableMentorsQuery(), CancellationToken.None);

        // Assert
        var mentor = Assert.Single(result);
        Assert.Equal(10, mentor.Id);
        Assert.True(mentor.IsAvailable);
        Assert.Null(mentor.UnavailableReason);
    }

    [Fact]
    public async Task Handle_WhenRecurringSchedulesOverlap_MarksMentorUnavailable()
    {
        // Arrange
        var mentor = new User
        {
            Id = 10,
            FullName = "Busy Mentor",
            Email = "busy@helix.test",
            Role = UserRole.Mentor,
            Status = UserStatus.Active,
        };
        var targetClass = new Class
        {
            Id = 100,
            Name = "Target Class",
            Status = ClassStatus.Upcoming,
            StartDate = new DateOnly(2026, 9, 1),
            EndDate = new DateOnly(2026, 12, 1),
            ScheduleSlots =
            [
                new ClassScheduleSlot(DayOfWeek.Monday, new TimeOnly(18, 0), new TimeOnly(19, 30)),
            ],
            Sessions = [],
        };
        var mentorClass = new Class
        {
            Id = 200,
            Name = "Existing Class",
            MentorId = mentor.Id,
            Status = ClassStatus.InProgress,
            StartDate = new DateOnly(2026, 9, 15),
            EndDate = new DateOnly(2026, 11, 15),
            ScheduleSlots =
            [
                new ClassScheduleSlot(DayOfWeek.Monday, new TimeOnly(19, 0), new TimeOnly(20, 30)),
            ],
            Sessions = [],
        };
        var context = new Mock<IApplicationDbContext>();
        context.Setup(item => item.Users).Returns(new List<User> { mentor }.BuildMockDbSet().Object);
        context.Setup(item => item.Classes).Returns(new List<Class> { targetClass, mentorClass }.BuildMockDbSet().Object);
        context.Setup(item => item.Sessions).Returns(new List<Session>().BuildMockDbSet().Object);
        AcademicTestData.Prepare(context);
        var handler = new GetAvailableMentorsQueryHandler(context.Object);

        // Act
        var result = await handler.Handle(new GetAvailableMentorsQuery(targetClass.Id), CancellationToken.None);

        // Assert
        var option = Assert.Single(result);
        Assert.False(option.IsAvailable);
        Assert.Contains("Existing Class", option.UnavailableReason);
    }

    [Fact]
    public async Task Handle_WhenUpcomingSessionsOverlap_MarksMentorUnavailable()
    {
        // Arrange
        var mentor = new User
        {
            Id = 10,
            FullName = "Busy Mentor",
            Email = "busy@helix.test",
            Role = UserRole.Mentor,
            Status = UserStatus.Active,
        };
        var targetClass = new Class
        {
            Id = 100,
            Name = "Target Class",
            Status = ClassStatus.Upcoming,
            Sessions =
            [
                new Session
                {
                    Id = 1,
                    ClassId = 100,
                    Status = SessionStatus.Upcoming,
                    SessionDate = new DateOnly(2026, 10, 5),
                    StartTime = new TimeOnly(18, 0),
                    EndTime = new TimeOnly(19, 30),
                },
            ],
        };
        var conflictingSession = new Session
        {
            Id = 2,
            ClassId = 200,
            MentorId = mentor.Id,
            Status = SessionStatus.Upcoming,
            SessionDate = new DateOnly(2026, 10, 5),
            StartTime = new TimeOnly(19, 0),
            EndTime = new TimeOnly(20, 0),
        };
        var context = new Mock<IApplicationDbContext>();
        context.Setup(item => item.Users).Returns(new List<User> { mentor }.BuildMockDbSet().Object);
        context.Setup(item => item.Classes).Returns(new List<Class> { targetClass }.BuildMockDbSet().Object);
        context.Setup(item => item.Sessions).Returns(new List<Session> { conflictingSession }.BuildMockDbSet().Object);
        AcademicTestData.Prepare(context);
        var handler = new GetAvailableMentorsQueryHandler(context.Object);

        // Act
        var result = await handler.Handle(new GetAvailableMentorsQuery(targetClass.Id), CancellationToken.None);

        // Assert
        var option = Assert.Single(result);
        Assert.False(option.IsAvailable);
        Assert.Contains("05/10/2026", option.UnavailableReason);
    }

    [Fact]
    public async Task Handle_WhenClassDoesNotExist_ThrowsNotFoundException()
    {
        // Arrange
        var context = new Mock<IApplicationDbContext>();
        context.Setup(item => item.Users).Returns(new List<User>().BuildMockDbSet().Object);
        context.Setup(item => item.Classes).Returns(new List<Class>().BuildMockDbSet().Object);
        context.Setup(item => item.Sessions).Returns(new List<Session>().BuildMockDbSet().Object);
        AcademicTestData.Prepare(context);
        var handler = new GetAvailableMentorsQueryHandler(context.Object);

        // Act & Assert
        await Assert.ThrowsAsync<NotFoundException>(() =>
            handler.Handle(new GetAvailableMentorsQuery(999), CancellationToken.None));
    }
}
