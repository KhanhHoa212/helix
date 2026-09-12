using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.Courses.Queries.GetCourses;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MockQueryable.Moq;
using Moq;

namespace Helix.UnitTests.Features.Courses;

using Program = Helix.Domain.Entities.Program;

public class GetCoursesQueryHandlerTests
{
    private readonly Mock<IApplicationDbContext> _contextMock = new();

    [Fact]
    public async Task Handle_WithProgramIdFilter_ReturnsCoursesForProgram()
    {
        // Arrange
        var program1 = new Program { Id = 1, Name = "Program 1" };
        var program2 = new Program { Id = 2, Name = "Program 2" };

        var courseList = new List<Course>
        {
            new() { Id = 1, ProgramId = 1, Program = program1, Name = "Course 1A", Level = CourseLevel.Beginner, Classes = new List<Class>() },
            new() { Id = 2, ProgramId = 1, Program = program1, Name = "Course 1B", Level = CourseLevel.Elementary, Classes = new List<Class>() },
            new() { Id = 3, ProgramId = 2, Program = program2, Name = "Course 2A", Level = CourseLevel.Intermediate, Classes = new List<Class>() },
        };

        var coursesMock = courseList.BuildMockDbSet();
        _contextMock.Setup(c => c.Courses).Returns(coursesMock.Object);

        var handler = new GetCoursesQueryHandler(_contextMock.Object);
        var query = new GetCoursesQuery(ProgramId: 1, PageNumber: 1, PageSize: 10);

        // Act
        var result = await handler.Handle(query, CancellationToken.None);

        // Assert
        Assert.NotNull(result);
        Assert.Equal(2, result.TotalCount);
        Assert.Equal(2, result.Items.Count);
        Assert.All(result.Items, item => Assert.Equal(1, item.ProgramId));
    }

    [Fact]
    public async Task Handle_WithLevelFilter_ReturnsCoursesForLevel()
    {
        // Arrange
        var program = new Program { Id = 1, Name = "Program 1" };
        var courseList = new List<Course>
        {
            new() { Id = 1, ProgramId = 1, Program = program, Name = "Course 1", Level = CourseLevel.Intermediate, Classes = new List<Class>() },
            new() { Id = 2, ProgramId = 1, Program = program, Name = "Course 2", Level = CourseLevel.Beginner, Classes = new List<Class>() },
        };

        var coursesMock = courseList.BuildMockDbSet();
        _contextMock.Setup(c => c.Courses).Returns(coursesMock.Object);

        var handler = new GetCoursesQueryHandler(_contextMock.Object);
        var query = new GetCoursesQuery(Level: CourseLevel.Intermediate, PageNumber: 1, PageSize: 10);

        // Act
        var result = await handler.Handle(query, CancellationToken.None);

        // Assert
        Assert.NotNull(result);
        Assert.Equal(1, result.TotalCount);
        Assert.Equal(CourseLevel.Intermediate, result.Items[0].Level);
    }
}
