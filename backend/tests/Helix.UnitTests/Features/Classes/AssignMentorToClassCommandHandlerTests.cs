using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.Classes.Commands.AssignMentor;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MockQueryable.Moq;
using Moq;

namespace Helix.UnitTests.Features.Classes;

using Program = Helix.Domain.Entities.Program;

public class AssignMentorToClassCommandHandlerTests
{
    private readonly Mock<IApplicationDbContext> _contextMock = new();

    [Fact]
    public async Task Handle_WithValidActiveMentor_AssignsMentorAndReturnsDto()
    {
        // Arrange
        var course = new Course { Id = 1, Name = "Course 1", Program = new Program { Id = 1, Name = "Program" } };
        var targetClass = new Class
        {
            Id = 10,
            CourseId = 1,
            Course = course,
            Name = "Class 10",
            MentorId = null,
            Enrollments = new List<Enrollment>(),
            Sessions = new List<Session>()
        };

        var mentorUser = new User
        {
            Id = 50,
            FullName = "Nguyen Van Mentor",
            Email = "mentor@helix.com",
            Role = UserRole.Mentor,
            Status = UserStatus.Active
        };

        var classesMock = new List<Class> { targetClass }.BuildMockDbSet();
        var usersMock = new List<User> { mentorUser }.BuildMockDbSet();

        _contextMock.Setup(c => c.Classes).Returns(classesMock.Object);
        _contextMock.Setup(c => c.Users).Returns(usersMock.Object);
        _contextMock.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()))
            .ReturnsAsync(1);

        var handler = new AssignMentorToClassCommandHandler(_contextMock.Object);
        var command = new AssignMentorToClassCommand(10, 50);

        // Act
        var result = await handler.Handle(command, CancellationToken.None);

        // Assert
        Assert.NotNull(result);
        Assert.Equal(50, result.MentorId);
        Assert.Equal("Nguyen Van Mentor", result.MentorName);
        Assert.Equal(50, targetClass.MentorId);

        _contextMock.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task Handle_WhenMentorIsNotActive_ThrowsConflictException()
    {
        // Arrange
        var targetClass = new Class { Id = 10, Course = new Course { Program = new Program() } };
        var inactiveMentor = new User
        {
            Id = 60,
            FullName = "Inactive Mentor",
            Role = UserRole.Mentor,
            Status = UserStatus.Inactive
        };

        var classesMock = new List<Class> { targetClass }.BuildMockDbSet();
        var usersMock = new List<User> { inactiveMentor }.BuildMockDbSet();

        _contextMock.Setup(c => c.Classes).Returns(classesMock.Object);
        _contextMock.Setup(c => c.Users).Returns(usersMock.Object);

        var handler = new AssignMentorToClassCommandHandler(_contextMock.Object);
        var command = new AssignMentorToClassCommand(10, 60);

        // Act & Assert
        await Assert.ThrowsAsync<ConflictException>(() => handler.Handle(command, CancellationToken.None));
    }

    [Fact]
    public async Task Handle_WhenUserIsNotMentor_ThrowsConflictException()
    {
        // Arrange
        var targetClass = new Class { Id = 10, Course = new Course { Program = new Program() } };
        var studentUser = new User
        {
            Id = 70,
            FullName = "Student User",
            Role = UserRole.Student,
            Status = UserStatus.Active
        };

        var classesMock = new List<Class> { targetClass }.BuildMockDbSet();
        var usersMock = new List<User> { studentUser }.BuildMockDbSet();

        _contextMock.Setup(c => c.Classes).Returns(classesMock.Object);
        _contextMock.Setup(c => c.Users).Returns(usersMock.Object);

        var handler = new AssignMentorToClassCommandHandler(_contextMock.Object);
        var command = new AssignMentorToClassCommand(10, 70);

        // Act & Assert
        await Assert.ThrowsAsync<ConflictException>(() => handler.Handle(command, CancellationToken.None));
    }

    [Fact]
    public async Task Handle_WhenClassIsArchived_ThrowsConflictException()
    {
        // Arrange
        var targetClass = new Class
        {
            Id = 10,
            Status = ClassStatus.Archived,
            Course = new Course { Program = new Program() }
        };

        var classesMock = new List<Class> { targetClass }.BuildMockDbSet();
        _contextMock.Setup(c => c.Classes).Returns(classesMock.Object);

        var handler = new AssignMentorToClassCommandHandler(_contextMock.Object);
        var command = new AssignMentorToClassCommand(10, 50);

        // Act & Assert
        var ex = await Assert.ThrowsAsync<ConflictException>(() => handler.Handle(command, CancellationToken.None));
        Assert.Contains("lưu trữ", ex.Message);
    }
}
