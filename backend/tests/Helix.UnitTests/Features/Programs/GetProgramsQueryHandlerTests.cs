using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.Programs.Queries.GetPrograms;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MockQueryable.Moq;
using Moq;

namespace Helix.UnitTests.Features.Programs;

using Program = Helix.Domain.Entities.Program;

public class GetProgramsQueryHandlerTests
{
    private readonly Mock<IApplicationDbContext> _contextMock = new();

    [Fact]
    public async Task Handle_WithStatusFilter_ReturnsFilteredPagedPrograms()
    {
        // Arrange
        var programList = new List<Program>
        {
            new() { Id = 1, Name = "Program Active 1", Status = ProgramStatus.Active, Courses = new List<Course>() },
            new() { Id = 2, Name = "Program Draft 1", Status = ProgramStatus.Draft, Courses = new List<Course>() },
            new() { Id = 3, Name = "Program Active 2", Status = ProgramStatus.Active, Courses = new List<Course>() },
        };

        var programsMock = programList.BuildMockDbSet();
        _contextMock.Setup(c => c.Programs).Returns(programsMock.Object);

        var handler = new GetProgramsQueryHandler(_contextMock.Object);
        var query = new GetProgramsQuery(Status: ProgramStatus.Active, PageNumber: 1, PageSize: 10);

        // Act
        var result = await handler.Handle(query, CancellationToken.None);

        // Assert
        Assert.NotNull(result);
        Assert.Equal(2, result.TotalCount);
        Assert.Equal(2, result.Items.Count);
        Assert.All(result.Items, item => Assert.Equal(ProgramStatus.Active, item.Status));
    }

    [Fact]
    public async Task Handle_WithSearchTerm_ReturnsMatchingPrograms()
    {
        // Arrange
        var programList = new List<Program>
        {
            new() { Id = 1, Name = "IELTS Preparation", Description = "Focus on IELTS", Status = ProgramStatus.Active, Courses = new List<Course>() },
            new() { Id = 2, Name = "Basic English", Description = "Beginner course", Status = ProgramStatus.Active, Courses = new List<Course>() },
        };

        var programsMock = programList.BuildMockDbSet();
        _contextMock.Setup(c => c.Programs).Returns(programsMock.Object);

        var handler = new GetProgramsQueryHandler(_contextMock.Object);
        var query = new GetProgramsQuery(SearchTerm: "ielts", PageNumber: 1, PageSize: 10);

        // Act
        var result = await handler.Handle(query, CancellationToken.None);

        // Assert
        Assert.NotNull(result);
        Assert.Equal(1, result.TotalCount);
        Assert.Equal("IELTS Preparation", result.Items[0].Name);
    }
}
