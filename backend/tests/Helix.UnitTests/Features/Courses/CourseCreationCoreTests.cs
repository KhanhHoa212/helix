using Helix.Application.Common.Exceptions;
using Helix.Application.Features.Courses.Common;
using Helix.Domain.Enums;
using Helix.UnitTests.Features.AcademicCore;

namespace Helix.UnitTests.Features.Courses;

public class CourseCreationCoreTests
{
    private static NewCourseInput Input() => new(1, "  AI Basics  ", CourseLevel.Beginner, "  Goal  ", "  Description  ");

    [Fact]
    public async Task CreateAsync_WhenProgramMissing_ThrowsNotFound()
    {
        var f = new AcademicCoreFixture();

        await Assert.ThrowsAsync<NotFoundException>(() => CourseCreationCore.CreateAsync(f.Db.Object, Input(), default));

        Assert.Empty(f.Courses);
    }

    [Fact]
    public async Task CreateAsync_WhenProgramArchived_ThrowsConflict()
    {
        var f = new AcademicCoreFixture();
        f.AddProgram(ProgramStatus.Archived);

        await Assert.ThrowsAsync<ConflictException>(() => CourseCreationCore.CreateAsync(f.Db.Object, Input(), default));

        Assert.Empty(f.Courses);
    }

    [Fact]
    public async Task CreateAsync_WhenProgramCompleted_ThrowsConflict()
    {
        var f = new AcademicCoreFixture();
        f.AddProgram(ProgramStatus.Completed);

        await Assert.ThrowsAsync<ConflictException>(() => CourseCreationCore.CreateAsync(f.Db.Object, Input(), default));

        Assert.Empty(f.Courses);
    }

    [Fact]
    public async Task CreateAsync_CreatesActiveTrimmedCourseWithoutSaving()
    {
        var f = new AcademicCoreFixture();
        f.AddProgram();

        var created = await CourseCreationCore.CreateAsync(f.Db.Object, Input(), default);

        var course = Assert.Single(f.Courses);
        Assert.Same(course, created.Entity);
        Assert.Equal("AI Basics", course.Name);
        Assert.Equal("Goal", course.Goal);
        Assert.Equal("Description", course.Description);
        Assert.Equal(1, course.ProgramId);
        Assert.Equal(CourseStatus.Active, course.Status);
        Assert.Equal(1, created.Program.Id);
        f.NotSaved();
    }
}
