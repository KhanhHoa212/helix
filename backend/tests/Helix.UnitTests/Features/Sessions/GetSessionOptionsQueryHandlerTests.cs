using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Sessions.Queries.GetSessionOptions;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.UnitTests.TestSupport;
using Moq;

namespace Helix.UnitTests.Features.Sessions;

public class GetSessionOptionsQueryHandlerTests
{
    [Fact]
    public async Task GetSessionOptions_WhenClassHasNoDefaultMentor_ReturnsSeparateClassAndMentorOptions()
    {
        // Arrange
        var coordinator = new User { Id = 1, Role = UserRole.Coordinator, Status = UserStatus.Active };
        var activeMentor = new User { Id = 2, FullName = "Mentor Active", Role = UserRole.Mentor, Status = UserStatus.Active };
        var inactiveMentor = new User { Id = 3, FullName = "Mentor Inactive", Role = UserRole.Mentor, Status = UserStatus.Inactive };
        var program = new Helix.Domain.Entities.Program { Id = 1, Name = "Hope English", CoordinatorId = 999 };
        var course = new Course { Id = 1, Name = "Elementary", ProgramId = program.Id, Program = program };
        var classEntity = new Class
        {
            Id = 10,
            Name = "Independent Class",
            CourseId = course.Id,
            Course = course,
            MentorId = null,
            Status = ClassStatus.InProgress
        };
        var completedClass = new Class
        {
            Id = 11,
            Name = "Historical Class",
            CourseId = course.Id,
            Course = course,
            Status = ClassStatus.Completed
        };
        var context = new Mock<IApplicationDbContext>();
        context.SetupGet(item => item.Users).Returns(MockDbSetFactory.Create(new List<User>
        {
            coordinator, activeMentor, inactiveMentor
        }).Object);
        context.SetupGet(item => item.Classes).Returns(MockDbSetFactory.Create(new List<Class>
        {
            classEntity, completedClass
        }).Object);
        var currentUser = new Mock<ICurrentUserService>();
        currentUser.SetupGet(item => item.IsAuthenticated).Returns(true);
        currentUser.SetupGet(item => item.UserId).Returns(coordinator.Id.ToString());
        var handler = new GetSessionOptionsQueryHandler(context.Object, currentUser.Object);

        // Act
        var result = await handler.Handle(new GetSessionOptionsQuery(), CancellationToken.None);

        // Assert
        Assert.Collection(
            result.Classes,
            item =>
            {
                Assert.Equal(completedClass.Id, item.Id);
                Assert.Equal(program.Id, item.ProgramId);
                Assert.Equal(course.Id, item.CourseId);
                Assert.False(item.CanSchedule);
            },
            item =>
            {
                Assert.Equal(classEntity.Id, item.Id);
                Assert.True(item.CanSchedule);
            });
        Assert.Collection(result.Mentors, item => Assert.Equal(activeMentor.Id, item.Id));
    }

    [Fact]
    public async Task GetSessionOptions_WhenActorIsAdmin_ReturnsOptions()
    {
        // Arrange
        var admin = new User { Id = 88, Role = UserRole.Admin, Status = UserStatus.Active };
        var activeMentor = new User { Id = 2, FullName = "Mentor Active", Role = UserRole.Mentor, Status = UserStatus.Active };
        var program = new Helix.Domain.Entities.Program { Id = 1, Name = "Hope English", CoordinatorId = 999 };
        var course = new Course { Id = 1, Name = "Elementary", ProgramId = program.Id, Program = program };
        var classEntity = new Class
        {
            Id = 10,
            Name = "Class 10",
            CourseId = course.Id,
            Course = course,
            MentorId = null,
            Status = ClassStatus.InProgress
        };
        var context = new Mock<IApplicationDbContext>();
        context.SetupGet(item => item.Users).Returns(MockDbSetFactory.Create(new List<User> { admin, activeMentor }).Object);
        context.SetupGet(item => item.Classes).Returns(MockDbSetFactory.Create(new List<Class> { classEntity }).Object);
        var currentUser = new Mock<ICurrentUserService>();
        currentUser.SetupGet(item => item.IsAuthenticated).Returns(true);
        currentUser.SetupGet(item => item.UserId).Returns(admin.Id.ToString());
        var handler = new GetSessionOptionsQueryHandler(context.Object, currentUser.Object);

        // Act
        var result = await handler.Handle(new GetSessionOptionsQuery(), CancellationToken.None);

        // Assert
        Assert.Single(result.Classes);
        Assert.Single(result.Mentors);
    }

    [Fact]
    public async Task GetSessionOptions_WhenActorIsMentor_ThrowsForbiddenAccess()
    {
        // Arrange
        var mentor = new User { Id = 2, FullName = "Mentor Active", Role = UserRole.Mentor, Status = UserStatus.Active };
        var context = new Mock<IApplicationDbContext>();
        context.SetupGet(item => item.Users).Returns(MockDbSetFactory.Create(new List<User> { mentor }).Object);
        var currentUser = new Mock<ICurrentUserService>();
        currentUser.SetupGet(item => item.IsAuthenticated).Returns(true);
        currentUser.SetupGet(item => item.UserId).Returns(mentor.Id.ToString());
        var handler = new GetSessionOptionsQueryHandler(context.Object, currentUser.Object);

        // Act & Assert
        await Assert.ThrowsAsync<Helix.Application.Common.Exceptions.ForbiddenAccessException>(
            () => handler.Handle(new GetSessionOptionsQuery(), CancellationToken.None));
    }
}
