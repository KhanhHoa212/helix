using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.Programs.Commands.DeleteProgram;
using Helix.Domain.Entities;
using MockQueryable.Moq;
using Moq;

namespace Helix.UnitTests.Features.Programs;

using Program = Helix.Domain.Entities.Program;

public class DeleteProgramCommandHandlerTests
{
    private readonly Mock<IApplicationDbContext> _context = new();

    public DeleteProgramCommandHandlerTests()
    {
        _context.Setup(c => c.ExecuteProgramConfigurationAsync(It.IsAny<long>(), It.IsAny<Func<CancellationToken, Task>>(), It.IsAny<CancellationToken>()))
            .Returns<long, Func<CancellationToken, Task>, CancellationToken>((_, operation, token) => operation(token));
    }

    [Fact]
    public async Task Handle_WhenProgramHasNoCourses_RemovesProgram()
    {
        var program = new Program { Id = 12, Name = "Unused program" };
        ConfigureContext(program);
        var handler = new DeleteProgramCommandHandler(_context.Object);

        var result = await handler.Handle(new DeleteProgramCommand(program.Id), CancellationToken.None);

        Assert.True(result);
        _context.Verify(item => item.Programs.Remove(program), Times.Once);
        _context.Verify(item => item.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task Handle_WhenProgramHasAnyCourse_ThrowsConflictException()
    {
        var program = new Program { Id = 12, Name = "Used program" };
        ConfigureContext(program, [new Course { Id = 25, ProgramId = program.Id }]);
        var handler = new DeleteProgramCommandHandler(_context.Object);

        await Assert.ThrowsAsync<ConflictException>(
            () => handler.Handle(new DeleteProgramCommand(program.Id), CancellationToken.None));

        _context.Verify(item => item.Programs.Remove(It.IsAny<Program>()), Times.Never);
        _context.Verify(item => item.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Handle_WhenProgramDoesNotExist_ThrowsNotFoundException()
    {
        ConfigureContext();
        var handler = new DeleteProgramCommandHandler(_context.Object);

        await Assert.ThrowsAsync<NotFoundException>(
            () => handler.Handle(new DeleteProgramCommand(999), CancellationToken.None));
    }

    private void ConfigureContext(
        Program? program = null,
        IReadOnlyCollection<Course>? courses = null)
    {
        var programs = program == null ? new List<Program>() : [program];
        _context.SetupGet(item => item.Programs).Returns(programs.BuildMockDbSet().Object);
        _context.SetupGet(item => item.Courses)
            .Returns((courses ?? []).AsQueryable().BuildMockDbSet().Object);
        _context.Setup(item => item.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);
        Helix.UnitTests.Features.Classes.AcademicTestData.ConfigureScheduleLock(_context);
    }
}
