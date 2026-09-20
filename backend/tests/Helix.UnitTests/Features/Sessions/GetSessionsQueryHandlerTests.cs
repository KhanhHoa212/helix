using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Sessions.Queries.GetSessions;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.UnitTests.TestSupport;
using Moq;

namespace Helix.UnitTests.Features.Sessions;

public class GetSessionsQueryHandlerTests
{
    [Fact]
    public async Task GetSessions_WhenCoordinatorDidNotCreatePrograms_ReturnsAllSessions()
    {
        // Arrange
        var coordinator = new User
        {
            Id = 99,
            Role = UserRole.Coordinator,
            Status = UserStatus.Active
        };
        var mentor = new User
        {
            Id = 2,
            FullName = "Mentor A",
            Role = UserRole.Mentor,
            Status = UserStatus.Active
        };
        var firstClass = CreateClass(10, "Class A", programCoordinatorId: 1);
        var secondClass = CreateClass(20, "Class B", programCoordinatorId: 2);
        var sessions = new List<Session>
        {
            CreateSession(100, firstClass, mentor, new DateOnly(2026, 9, 15)),
            CreateSession(200, secondClass, mentor, new DateOnly(2026, 9, 16))
        };
        var context = new Mock<IApplicationDbContext>();
        context.SetupGet(item => item.Users)
            .Returns(MockDbSetFactory.Create(new List<User> { coordinator }).Object);
        context.SetupGet(item => item.Sessions)
            .Returns(MockDbSetFactory.Create(sessions).Object);
        var currentUser = new Mock<ICurrentUserService>();
        currentUser.SetupGet(item => item.IsAuthenticated).Returns(true);
        currentUser.SetupGet(item => item.UserId).Returns(coordinator.Id.ToString());
        var clock = new Mock<IDateTimeService>();
        var handler = new GetSessionsQueryHandler(
            context.Object,
            currentUser.Object,
            clock.Object);

        // Act
        var result = await handler.Handle(new GetSessionsQuery(), CancellationToken.None);

        // Assert
        Assert.Equal(2, result.TotalCount);
        Assert.Collection(
            result.Items,
            item => Assert.Equal(firstClass.Id, item.ClassId),
            item => Assert.Equal(secondClass.Id, item.ClassId));
    }

    [Fact]
    public async Task GetSessions_WithAcademicAndMentorFilters_ReturnsMatchingSessions()
    {
        // Arrange
        var coordinator = new User { Id = 99, Role = UserRole.Coordinator, Status = UserStatus.Active };
        var firstMentor = new User { Id = 2, FullName = "Mentor A" };
        var secondMentor = new User { Id = 3, FullName = "Mentor B" };
        var firstClass = CreateClass(10, "Class A", programCoordinatorId: 1);
        var secondClass = CreateClass(20, "Class B", programCoordinatorId: 2);
        var sessions = new List<Session>
        {
            CreateSession(100, firstClass, firstMentor, new DateOnly(2026, 9, 15)),
            CreateSession(200, secondClass, secondMentor, new DateOnly(2026, 9, 16))
        };
        var context = new Mock<IApplicationDbContext>();
        context.SetupGet(item => item.Users)
            .Returns(MockDbSetFactory.Create(new List<User> { coordinator }).Object);
        context.SetupGet(item => item.Sessions)
            .Returns(MockDbSetFactory.Create(sessions).Object);
        var currentUser = new Mock<ICurrentUserService>();
        currentUser.SetupGet(item => item.IsAuthenticated).Returns(true);
        currentUser.SetupGet(item => item.UserId).Returns(coordinator.Id.ToString());
        var handler = new GetSessionsQueryHandler(
            context.Object,
            currentUser.Object,
            Mock.Of<IDateTimeService>());

        // Act
        var result = await handler.Handle(
            new GetSessionsQuery(
                CourseId: secondClass.CourseId,
                ProgramId: secondClass.Course.ProgramId,
                MentorId: secondMentor.Id),
            CancellationToken.None);

        // Assert
        var item = Assert.Single(result.Items);
        Assert.Equal(secondClass.Id, item.ClassId);
        Assert.Equal(secondMentor.Id, item.MentorId);
    }

    private static Class CreateClass(long id, string name, long programCoordinatorId)
    {
        var program = new Helix.Domain.Entities.Program
        {
            Id = id,
            CoordinatorId = programCoordinatorId
        };
        var course = new Course
        {
            Id = id,
            ProgramId = program.Id,
            Program = program
        };
        return new Class
        {
            Id = id,
            Name = name,
            CourseId = course.Id,
            Course = course
        };
    }

    private static Session CreateSession(
        long id,
        Class classEntity,
        User mentor,
        DateOnly date) => new()
        {
            Id = id,
            ClassId = classEntity.Id,
            Class = classEntity,
            MentorId = mentor.Id,
            Mentor = mentor,
            SessionDate = date,
            StartTime = new TimeOnly(19, 0),
            EndTime = new TimeOnly(20, 0),
            Status = SessionStatus.Upcoming
        };
}
