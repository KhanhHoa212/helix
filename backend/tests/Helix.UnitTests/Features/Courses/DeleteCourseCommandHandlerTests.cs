using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.Courses.Commands.DeleteCourse;
using Helix.Domain.Entities;
using MockQueryable.Moq;
using Moq;

namespace Helix.UnitTests.Features.Courses;

public class DeleteCourseCommandHandlerTests
{
    private readonly Mock<IApplicationDbContext> _context = new();

    [Fact]
    public async Task Handle_WhenCourseHasNoClasses_RemovesCourse()
    {
        var course = new Course { Id = 25, Name = "Unused course" };
        ConfigureContext(course);
        var handler = new DeleteCourseCommandHandler(_context.Object);

        var result = await handler.Handle(new DeleteCourseCommand(course.Id), CancellationToken.None);

        Assert.True(result);
        _context.Verify(item => item.Courses.Remove(course), Times.Once);
        _context.Verify(item => item.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task Handle_WhenCourseDoesNotExist_ThrowsNotFoundException()
    {
        ConfigureContext();
        var handler = new DeleteCourseCommandHandler(_context.Object);

        await Assert.ThrowsAsync<NotFoundException>(
            () => handler.Handle(new DeleteCourseCommand(999), CancellationToken.None));
    }

    [Fact]
    public async Task Handle_WhenCourseHasAnyClass_ThrowsConflictException()
    {
        var course = new Course { Id = 25, Name = "Used course" };
        ConfigureContext(course, [new Class { Id = 50, CourseId = course.Id }]);
        var handler = new DeleteCourseCommandHandler(_context.Object);

        await Assert.ThrowsAsync<ConflictException>(
            () => handler.Handle(new DeleteCourseCommand(course.Id), CancellationToken.None));

        _context.Verify(item => item.Courses.Remove(It.IsAny<Course>()), Times.Never);
        _context.Verify(item => item.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    private void ConfigureContext(
        Course? course = null,
        IReadOnlyCollection<Class>? classes = null)
    {
        var courses = course == null ? new List<Course>() : [course];
        _context.SetupGet(item => item.Courses).Returns(courses.BuildMockDbSet().Object);
        _context.SetupGet(item => item.Classes)
            .Returns((classes ?? []).AsQueryable().BuildMockDbSet().Object);
        _context.Setup(item => item.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);
    }
}
