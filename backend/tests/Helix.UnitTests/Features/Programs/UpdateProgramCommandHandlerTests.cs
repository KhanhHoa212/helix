using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.Programs.Commands.UpdateProgram;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MockQueryable.Moq;
using Moq;

namespace Helix.UnitTests.Features.Programs;

using Program = Helix.Domain.Entities.Program;

public class UpdateProgramCommandHandlerTests
{
    private readonly Mock<IApplicationDbContext> _contextMock = new();

    [Fact]
    public async Task Handle_WhenProgramExists_UpdatesAndReturnsProgramDto()
    {
        // Arrange
        var existingProgram = new Program
        {
            Id = 5,
            Name = "Old Name",
            Description = "Old Description",
            Status = ProgramStatus.Draft,
            StartDate = new DateOnly(2026, 1, 1),
            EndDate = new DateOnly(2026, 6, 30),
            Courses = new List<Course>()
        };

        var programsMock = new List<Program> { existingProgram }.BuildMockDbSet();
        var usersMock = new List<User>().BuildMockDbSet();

        _contextMock.Setup(c => c.Programs).Returns(programsMock.Object);
        _contextMock.Setup(c => c.Users).Returns(usersMock.Object);
        _contextMock.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()))
            .ReturnsAsync(1);

        var handler = new UpdateProgramCommandHandler(_contextMock.Object, Mock.Of<Helix.Application.Contracts.Services.IDateTimeService>(clock => clock.UtcNow == new DateTime(2026, 1, 1, 0, 0, 0, DateTimeKind.Utc)));
        var command = new UpdateProgramCommand(
            5,
            "Updated English Program",
            "Updated Description",
            ProgramStatus.Active,
            new DateOnly(2026, 2, 1),
            new DateOnly(2026, 7, 31),
            "https://newlink.com"
        );

        // Act
        var result = await handler.Handle(command, CancellationToken.None);

        // Assert
        Assert.NotNull(result);
        Assert.Equal(5, result.Id);
        Assert.Equal("Updated English Program", result.Name);
        Assert.Equal("Updated Description", result.Description);
        Assert.Equal(ProgramStatus.Active, result.Status);
        Assert.Equal(new DateOnly(2026, 2, 1), result.StartDate);
        Assert.Equal(new DateOnly(2026, 7, 31), result.EndDate);
        Assert.Equal("https://newlink.com", result.HopeSchoolLink);

        _contextMock.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task Handle_WhenProgramDoesNotExist_ThrowsNotFoundException()
    {
        // Arrange
        var programsMock = new List<Program>().BuildMockDbSet();
        _contextMock.Setup(c => c.Programs).Returns(programsMock.Object);

        var handler = new UpdateProgramCommandHandler(_contextMock.Object, Mock.Of<Helix.Application.Contracts.Services.IDateTimeService>(clock => clock.UtcNow == new DateTime(2026, 1, 1, 0, 0, 0, DateTimeKind.Utc)));
        var command = new UpdateProgramCommand(999, "Non-existent", null, ProgramStatus.Active, null, null, null);

        // Act & Assert
        await Assert.ThrowsAsync<NotFoundException>(() => handler.Handle(command, CancellationToken.None));
    }

    [Fact]
    public async Task Handle_WhenProgramIsArchived_ThrowsConflictException()
    {
        var program = new Program { Id = 5, Status = ProgramStatus.Archived };
        _contextMock.SetupGet(item => item.Programs)
            .Returns(new List<Program> { program }.BuildMockDbSet().Object);
        var handler = new UpdateProgramCommandHandler(_contextMock.Object, Mock.Of<Helix.Application.Contracts.Services.IDateTimeService>(clock => clock.UtcNow == new DateTime(2026, 1, 1, 0, 0, 0, DateTimeKind.Utc)));
        var command = new UpdateProgramCommand(
            program.Id,
            "Archived program",
            null,
            ProgramStatus.Draft,
            null,
            null,
            null);

        await Assert.ThrowsAsync<ConflictException>(
            () => handler.Handle(command, CancellationToken.None));

        _contextMock.Verify(
            item => item.SaveChangesAsync(It.IsAny<CancellationToken>()),
            Times.Never);
    }
}
