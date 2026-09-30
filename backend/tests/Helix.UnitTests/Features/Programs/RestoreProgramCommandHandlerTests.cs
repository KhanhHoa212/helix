using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.Programs.Commands.RestoreProgram;
using Helix.Domain.Enums;
using MockQueryable.Moq;
using Moq;

namespace Helix.UnitTests.Features.Programs;

using Program = Helix.Domain.Entities.Program;

public class RestoreProgramCommandHandlerTests
{
    private readonly Mock<IApplicationDbContext> _context = new();

    [Fact]
    public async Task Handle_WhenProgramIsArchived_RestoresAsDraft()
    {
        var program = new Program { Id = 12, Status = ProgramStatus.Archived };
        ConfigureContext(program);
        var handler = new RestoreProgramCommandHandler(_context.Object);

        var result = await handler.Handle(new RestoreProgramCommand(program.Id), CancellationToken.None);

        Assert.True(result);
        Assert.Equal(ProgramStatus.Draft, program.Status);
        _context.Verify(item => item.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task Handle_WhenProgramIsNotArchived_ReturnsWithoutSaving()
    {
        var program = new Program { Id = 12, Status = ProgramStatus.Active };
        ConfigureContext(program);
        var handler = new RestoreProgramCommandHandler(_context.Object);

        var result = await handler.Handle(new RestoreProgramCommand(program.Id), CancellationToken.None);

        Assert.True(result);
        Assert.Equal(ProgramStatus.Active, program.Status);
        _context.Verify(item => item.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Handle_WhenProgramDoesNotExist_ThrowsNotFoundException()
    {
        ConfigureContext();
        var handler = new RestoreProgramCommandHandler(_context.Object);

        await Assert.ThrowsAsync<NotFoundException>(
            () => handler.Handle(new RestoreProgramCommand(999), CancellationToken.None));
    }

    private void ConfigureContext(Program? program = null)
    {
        var programs = program == null ? new List<Program>() : [program];
        _context.SetupGet(item => item.Programs).Returns(programs.BuildMockDbSet().Object);
        _context.Setup(item => item.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);
    }
}
