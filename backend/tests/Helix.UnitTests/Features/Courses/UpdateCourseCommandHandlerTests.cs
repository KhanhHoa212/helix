using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.Courses.Commands.UpdateCourse;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MockQueryable.Moq;
using Moq;

namespace Helix.UnitTests.Features.Courses;

using Program = Helix.Domain.Entities.Program;

public class UpdateCourseCommandHandlerTests
{
    private readonly Mock<IApplicationDbContext> _contextMock = new();

    [Fact]
    public async Task Handle_WhenCourseExists_UpdatesAndReturnsCourseDto()
    {
        // Arrange
        var program = new Program { Id = 1, Name = "Main Program" };
        var course = new Course
        {
            Id = 10,
            ProgramId = 1,
            Program = program,
            Name = "Old Course",
            Level = CourseLevel.Beginner,
            Status = CourseStatus.Active,
            Classes = new List<Class>()
        };

        var coursesMock = new List<Course> { course }.BuildMockDbSet();
        _contextMock.Setup(c => c.Courses).Returns(coursesMock.Object);
        _contextMock.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()))
            .ReturnsAsync(1);

        var handler = new UpdateCourseCommandHandler(_contextMock.Object);
        var command = new UpdateCourseCommand(
            10,
            "Updated Course Name",
            CourseLevel.Elementary,
            "Updated Goal",
            "Updated Description"
        );

        // Act
        var result = await handler.Handle(command, CancellationToken.None);

        // Assert
        Assert.NotNull(result);
        Assert.Equal(10, result.Id);
        Assert.Equal("Updated Course Name", result.Name);
        Assert.Equal(CourseLevel.Elementary, result.Level);
        Assert.Equal("Updated Goal", result.Goal);
        Assert.Equal("Updated Description", result.Description);

        _contextMock.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task Handle_WhenCourseDoesNotExist_ThrowsNotFoundException()
    {
        // Arrange
        var coursesMock = new List<Course>().BuildMockDbSet();
        _contextMock.Setup(c => c.Courses).Returns(coursesMock.Object);

        var handler = new UpdateCourseCommandHandler(_contextMock.Object);
        var command = new UpdateCourseCommand(999, "Course", CourseLevel.Beginner, null, null);

        // Act & Assert
        await Assert.ThrowsAsync<NotFoundException>(() => handler.Handle(command, CancellationToken.None));
    }

    [Fact]
    public async Task Handle_WhenUpdatingMetadata_PreservesLifecycleStatus()
    {
        var program = new Program { Id = 1, Name = "Main Program" };
        var course = new Course
        {
            Id = 10,
            ProgramId = program.Id,
            Program = program,
            Name = "Archived Course",
            Level = CourseLevel.Beginner,
            Status = CourseStatus.Archived,
            Classes = []
        };
        _contextMock.Setup(item => item.Courses)
            .Returns(new List<Course> { course }.BuildMockDbSet().Object);
        _contextMock.Setup(item => item.SaveChangesAsync(It.IsAny<CancellationToken>()))
            .ReturnsAsync(1);
        var handler = new UpdateCourseCommandHandler(_contextMock.Object);

        var result = await handler.Handle(
            new UpdateCourseCommand(10, "Updated name", CourseLevel.Elementary, null, null),
            CancellationToken.None);

        Assert.Equal(CourseStatus.Archived, course.Status);
        Assert.Equal(CourseStatus.Archived, result.Status);
    }
}
