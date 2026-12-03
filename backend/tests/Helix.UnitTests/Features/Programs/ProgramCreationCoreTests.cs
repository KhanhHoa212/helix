using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.Programs.Common;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MockQueryable.Moq;
using Moq;

namespace Helix.UnitTests.Features.Programs;

using Program = Helix.Domain.Entities.Program;

public class ProgramCreationCoreTests
{
    private static (Mock<IApplicationDbContext> Context, List<Program> Programs) Context()
    {
        var programs = new List<Program>();
        var programSet = programs.BuildMockDbSet();
        programSet.Setup(s => s.Add(It.IsAny<Program>())).Callback<Program>(programs.Add);
        var context = new Mock<IApplicationDbContext>();
        context.SetupGet(c => c.Users).Returns(new List<User>().BuildMockDbSet().Object);
        context.SetupGet(c => c.Programs).Returns(programSet.Object);
        return (context, programs);
    }

    private static NewProgramInput Input(ProgramStatus? status = null, DateOnly? start = null, DateOnly? end = null) =>
        status is null
            ? new("Fa26", null, start, end, null)
            : new("Fa26", null, start, end, null, status.Value);

    [Fact]
    public async Task CreateAsync_WhenStatusNotGiven_CreatesDraftProgram()
    {
        var (context, programs) = Context();

        await ProgramCreationCore.CreateAsync(context.Object, null, Input(), default);

        Assert.Equal(ProgramStatus.Draft, Assert.Single(programs).Status);
    }

    [Fact]
    public async Task CreateAsync_WhenActiveWithBothDates_CreatesActiveProgram()
    {
        var (context, programs) = Context();

        await ProgramCreationCore.CreateAsync(context.Object, null,
            Input(ProgramStatus.Active, new DateOnly(2026, 12, 1), new DateOnly(2027, 6, 30)), default);

        Assert.Equal(ProgramStatus.Active, Assert.Single(programs).Status);
    }

    [Fact]
    public async Task CreateAsync_WhenActiveWithoutDates_ThrowsConflictAndAddsNothing()
    {
        var (context, programs) = Context();

        await Assert.ThrowsAsync<ConflictException>(() =>
            ProgramCreationCore.CreateAsync(context.Object, null, Input(ProgramStatus.Active), default));

        Assert.Empty(programs);
    }

    [Theory]
    [InlineData(ProgramStatus.Archived)]
    [InlineData(ProgramStatus.Completed)]
    public async Task CreateAsync_WhenStatusIsNotDraftOrActive_ThrowsInvalidOperation(ProgramStatus status)
    {
        var (context, programs) = Context();

        await Assert.ThrowsAsync<InvalidOperationException>(() =>
            ProgramCreationCore.CreateAsync(context.Object, null, Input(status), default));

        Assert.Empty(programs);
    }
}
