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

    [Fact]
    public async Task Handle_WithPaddedText_TrimsFieldsBeforeReturningProgram()
    {
        // Arrange
        var programs = new List<Program>();
        var programsMock = programs.BuildMockDbSet();
        var users = new List<User>().BuildMockDbSet();

        _contextMock.Setup(c => c.Users).Returns(users.Object);
        _contextMock.Setup(c => c.Programs).Returns(programsMock.Object);
        _contextMock.Setup(c => c.Programs.Add(It.IsAny<Program>()))
            .Callback<Program>(p => programs.Add(p));
        _contextMock.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()))
            .ReturnsAsync(1);
        _currentUserServiceMock.Setup(s => s.UserId).Returns((string?)null);

        var handler = new CreateProgramCommandHandler(_contextMock.Object, _currentUserServiceMock.Object);
        var command = new CreateProgramCommand(
            "  English for Hope 2026  ",
            "  Program description  ",
            new DateOnly(2026, 9, 1),
            new DateOnly(2026, 12, 31),
            "  https://hopeschool.edu.vn  ");

        // Act
        var result = await handler.Handle(command, CancellationToken.None);

        // Assert
        Assert.NotNull(result);
        Assert.Equal("English for Hope 2026", result.Name);
        Assert.Equal("Program description", result.Description);
        Assert.Equal("https://hopeschool.edu.vn", result.HopeSchoolLink);
        Assert.Equal(ProgramStatus.Draft, result.Status);
        Assert.Equal(command.StartDate, result.StartDate);
        Assert.Equal(command.EndDate, result.EndDate);
        Assert.Equal(result.Name, Assert.Single(programs).Name);

        _contextMock.Verify(c => c.Programs.Add(It.IsAny<Program>()), Times.Once);
        _contextMock.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task Handle_WhenNumericUserIdIsNotFound_ReturnsUnassignedDraft()
    {
        // Arrange
        var programs = new List<Program>();
        var programsMock = programs.BuildMockDbSet();
        var users = new List<User>().BuildMockDbSet();

        _contextMock.Setup(c => c.Users).Returns(users.Object);
        _contextMock.Setup(c => c.Programs).Returns(programsMock.Object);
        _contextMock.Setup(c => c.Programs.Add(It.IsAny<Program>()))
            .Callback<Program>(p => programs.Add(p));
        _contextMock.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()))
            .ReturnsAsync(1);
        _currentUserServiceMock.Setup(s => s.UserId).Returns("999");

        var handler = new CreateProgramCommandHandler(_contextMock.Object, _currentUserServiceMock.Object);
        var command = new CreateProgramCommand("Valid Program", null, null, null, null);

        // Act
        var result = await handler.Handle(command, CancellationToken.None);

        // Assert
        Assert.NotNull(result);
        Assert.Null(result.CoordinatorId);
        Assert.Null(result.CoordinatorName);
        Assert.Equal(ProgramStatus.Draft, result.Status);
        Assert.Null(Assert.Single(programs).CoordinatorId);

        _contextMock.Verify(c => c.Programs.Add(It.IsAny<Program>()), Times.Once);
        _contextMock.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task Handle_WhenUserIdIsNotNumeric_ReturnsUnassignedDraft()
    {
        // Arrange
        var programs = new List<Program>();
        var programsMock = programs.BuildMockDbSet();
        var users = new List<User>().BuildMockDbSet();

        _contextMock.Setup(c => c.Users).Returns(users.Object);
        _contextMock.Setup(c => c.Programs).Returns(programsMock.Object);
        _contextMock.Setup(c => c.Programs.Add(It.IsAny<Program>()))
            .Callback<Program>(p => programs.Add(p));
        _contextMock.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()))
            .ReturnsAsync(1);
        _currentUserServiceMock.Setup(s => s.UserId).Returns("abc");

        var handler = new CreateProgramCommandHandler(_contextMock.Object, _currentUserServiceMock.Object);
        var command = new CreateProgramCommand("Valid Program", null, null, null, null);

        // Act
        var result = await handler.Handle(command, CancellationToken.None);

        // Assert
        Assert.NotNull(result);
        Assert.Null(result.CoordinatorId);
        Assert.Null(result.CoordinatorName);
        Assert.Equal(ProgramStatus.Draft, result.Status);
        Assert.Null(Assert.Single(programs).CoordinatorId);

        _contextMock.Verify(c => c.Programs.Add(It.IsAny<Program>()), Times.Once);
        _contextMock.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task Handle_WhenSaveThrows_PropagatesTheSaveException()
    {
        // Arrange
        var programs = new List<Program>();
        var programsMock = programs.BuildMockDbSet();
        var users = new List<User>().BuildMockDbSet();
        var failure = new InvalidOperationException("Save failed for this unit test.");

        _contextMock.Setup(c => c.Users).Returns(users.Object);
        _contextMock.Setup(c => c.Programs).Returns(programsMock.Object);
        _contextMock.Setup(c => c.Programs.Add(It.IsAny<Program>()))
            .Callback<Program>(p => programs.Add(p));
        _contextMock.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()))
            .ThrowsAsync(failure);
        _currentUserServiceMock.Setup(s => s.UserId).Returns((string?)null);

        var handler = new CreateProgramCommandHandler(_contextMock.Object, _currentUserServiceMock.Object);
        var command = new CreateProgramCommand("Valid Program", null, null, null, null);

        // Act & Assert
        var exception = await Assert.ThrowsAsync<InvalidOperationException>(
            () => handler.Handle(command, CancellationToken.None));

        Assert.Same(failure, exception);
        Assert.Single(programs);
        _contextMock.Verify(c => c.Programs.Add(It.IsAny<Program>()), Times.Once);
        _contextMock.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task Handle_WhenAuditScopeActive_EnrichesCreatedProgramId()
    {
        // Arrange
        var programs = new List<Program>();
        var programsMock = programs.BuildMockDbSet();
        var users = new List<User>().BuildMockDbSet();

        _contextMock.Setup(c => c.Users).Returns(users.Object);
        _contextMock.Setup(c => c.Programs).Returns(programsMock.Object);
        _contextMock.Setup(c => c.Programs.Add(It.IsAny<Program>()))
            .Callback<Program>(p =>
            {
                p.Id = 77;
                programs.Add(p);
            });
        _contextMock.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()))
            .ReturnsAsync(1);
        _currentUserServiceMock.Setup(s => s.UserId).Returns((string?)null);

        var auditScope = new Helix.Application.Common.Security.AuditScope
        {
            Current = new AuditLog { Action = "Program.Created" }
        };

        var handler = new CreateProgramCommandHandler(_contextMock.Object, _currentUserServiceMock.Object, auditScope);
        var command = new CreateProgramCommand("English 77", null, null, null, null);

        // Act
        var result = await handler.Handle(command, CancellationToken.None);

        // Assert
        Assert.NotNull(result);
        Assert.Equal(77, result.Id);
        Assert.Equal("77", auditScope.Current.EntityId);
        _contextMock.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Exactly(2));
    }
}
