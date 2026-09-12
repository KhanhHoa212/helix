using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Programs.Commands.CreateProgram;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MockQueryable.Moq;
using Moq;

namespace Helix.UnitTests.Features.Programs;

using Program = Helix.Domain.Entities.Program;

public class CreateProgramCommandHandlerTests
{
    private readonly Mock<IApplicationDbContext> _contextMock = new();
    private readonly Mock<ICurrentUserService> _currentUserServiceMock = new();

    [Fact]
    public async Task Handle_WithValidCommand_CreatesAndReturnsProgramDto()
    {
        // Arrange
        var users = new List<User>().BuildMockDbSet();
        var programs = new List<Program>();
        var programsMock = programs.BuildMockDbSet();

        _contextMock.Setup(c => c.Users).Returns(users.Object);
        _contextMock.Setup(c => c.Programs).Returns(programsMock.Object);
        _contextMock.Setup(c => c.Programs.Add(It.IsAny<Program>()))
            .Callback<Program>(p => programs.Add(p));
        _contextMock.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()))
            .ReturnsAsync(1);

        _currentUserServiceMock.Setup(s => s.UserId).Returns((string?)null);

        var handler = new CreateProgramCommandHandler(_contextMock.Object, _currentUserServiceMock.Object);
        var command = new CreateProgramCommand(
            "English for Hope 2026",
            "A comprehensive English program for Hope School students.",
            new DateOnly(2026, 9, 1),
            new DateOnly(2026, 12, 31),
            "https://hopeschool.edu.vn"
        );

        // Act
        var result = await handler.Handle(command, CancellationToken.None);

        // Assert
        Assert.NotNull(result);
        Assert.Equal("English for Hope 2026", result.Name);
        Assert.Equal("A comprehensive English program for Hope School students.", result.Description);
        Assert.Equal(ProgramStatus.Draft, result.Status);
        Assert.Equal(new DateOnly(2026, 9, 1), result.StartDate);
        Assert.Equal(new DateOnly(2026, 12, 31), result.EndDate);
        Assert.Null(result.CoordinatorId);
        Assert.Equal(0, result.CoursesCount);

        _contextMock.Verify(c => c.Programs.Add(It.IsAny<Program>()), Times.Once);
        _contextMock.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task Handle_WhenCoordinatorIsAuthenticated_AssignsCoordinatorIdAndName()
    {
        // Arrange
        var coordinator = new User
        {
            Id = 10,
            FullName = "Le Thi Minh Chi",
            Email = "chi.le@fpt.edu.vn",
            Role = UserRole.Coordinator,
            Status = UserStatus.Active
        };

        var users = new List<User> { coordinator }.BuildMockDbSet();
        var programs = new List<Program>();
        var programsMock = programs.BuildMockDbSet();

        _contextMock.Setup(c => c.Users).Returns(users.Object);
        _contextMock.Setup(c => c.Programs).Returns(programsMock.Object);
        _contextMock.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()))
            .ReturnsAsync(1);

        _currentUserServiceMock.Setup(s => s.UserId).Returns("10");

        var handler = new CreateProgramCommandHandler(_contextMock.Object, _currentUserServiceMock.Object);
        var command = new CreateProgramCommand("Program with Coordinator", null, null, null, null);

        // Act
        var result = await handler.Handle(command, CancellationToken.None);

        // Assert
        Assert.NotNull(result);
        Assert.Equal(10, result.CoordinatorId);
        Assert.Equal("Le Thi Minh Chi", result.CoordinatorName);
    }
}
