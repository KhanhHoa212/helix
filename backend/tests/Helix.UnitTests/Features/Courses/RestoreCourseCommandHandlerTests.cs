using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.Courses.Commands.RestoreCourse;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MockQueryable.Moq;
using Moq;

namespace Helix.UnitTests.Features.Courses;

using Program = Helix.Domain.Entities.Program;

public class RestoreCourseCommandHandlerTests
{
    private readonly Mock<IApplicationDbContext> _context = new();

    [Fact]
    public async Task Handle_WhenParentProgramIsNotArchived_RestoresCourse()
    {
        var course = CreateCourse(CourseStatus.Archived, ProgramStatus.Active);
        ConfigureContext(course);
        var handler = new RestoreCourseCommandHandler(_context.Object);

        var result = await handler.Handle(new RestoreCourseCommand(course.Id), CancellationToken.None);

        Assert.True(result);
        Assert.Equal(CourseStatus.Active, course.Status);
        _context.Verify(item => item.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task Handle_WhenCourseIsAlreadyActive_ReturnsWithoutSaving()
    {
        var course = CreateCourse(CourseStatus.Active, ProgramStatus.Active);
        ConfigureContext(course);
        var handler = new RestoreCourseCommandHandler(_context.Object);

        var result = await handler.Handle(new RestoreCourseCommand(course.Id), CancellationToken.None);

        Assert.True(result);
        _context.Verify(item => item.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Handle_WhenParentProgramIsArchived_ThrowsConflictException()
    {
        var course = CreateCourse(CourseStatus.Archived, ProgramStatus.Archived);
        ConfigureContext(course);
        var handler = new RestoreCourseCommandHandler(_context.Object);

        await Assert.ThrowsAsync<ConflictException>(
            () => handler.Handle(new RestoreCourseCommand(course.Id), CancellationToken.None));

        Assert.Equal(CourseStatus.Archived, course.Status);
        _context.Verify(item => item.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Handle_WhenCourseDoesNotExist_ThrowsNotFoundException()
    {
        ConfigureContext();
        var handler = new RestoreCourseCommandHandler(_context.Object);

        await Assert.ThrowsAsync<NotFoundException>(
            () => handler.Handle(new RestoreCourseCommand(999), CancellationToken.None));
    }

    private static Course CreateCourse(CourseStatus courseStatus, ProgramStatus programStatus)
    {
        var program = new Program { Id = 7, Status = programStatus };
        return new Course
        {
            Id = 25,
            ProgramId = program.Id,
            Program = program,
            Status = courseStatus
        };
    }

    private void ConfigureContext(Course? course = null)
    {
        var courses = course == null ? new List<Course>() : [course];
        _context.SetupGet(item => item.Courses).Returns(courses.BuildMockDbSet().Object);
        _context.Setup(item => item.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);
    }
}
