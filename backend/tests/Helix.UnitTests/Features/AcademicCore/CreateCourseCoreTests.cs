using Helix.Application.Common.Exceptions;
using Helix.Application.Features.Courses.Commands.CreateCourse;
using Helix.Domain.Enums;

namespace Helix.UnitTests.Features.AcademicCore;

[Trait("Report", "UT-ACAD-04")]
public class CreateCourseCoreTests
{
    private static CreateCourseCommand Command() => new(1, "  Course  ", CourseLevel.Beginner, "  Goal  ", "  Description  ");

    [Fact]
    public async Task Create_WithEligibleProgram_CreatesActiveCourseAndTrimsText()
    {
        var f = new AcademicCoreFixture();
        f.AddProgram();
        var result = await new CreateCourseCommandHandler(f.Db.Object).Handle(Command(), default);
        var course = Assert.Single(f.Courses);
        Assert.Equal("Course", course.Name);
        Assert.Equal("Goal", course.Goal);
        Assert.Equal("Description", course.Description);
        Assert.Equal(1, course.ProgramId);
        Assert.Equal(CourseStatus.Active, course.Status);
        Assert.Equal(course.Name, result.Name);
        Assert.Equal(CourseStatus.Active, result.Status);
        f.SavedOnce();
    }

    [Fact]
    public async Task Create_WhenProgramMissing_RejectsWithoutSaving()
    {
        var f = new AcademicCoreFixture();
        await Assert.ThrowsAsync<NotFoundException>(() => new CreateCourseCommandHandler(f.Db.Object).Handle(Command(), default));
        Assert.Empty(f.Courses);
        f.NotSaved();
    }

    [Fact]
    public async Task Create_WhenProgramArchived_RejectsWithoutSaving()
    {
        var f = new AcademicCoreFixture();
        f.AddProgram(ProgramStatus.Archived);
        await Assert.ThrowsAsync<ConflictException>(() => new CreateCourseCommandHandler(f.Db.Object).Handle(Command(), default));
        Assert.Empty(f.Courses);
        f.NotSaved();
    }

    [Fact]
    public async Task Create_WhenProgramCompleted_RejectsWithoutSaving()
    {
        var f = new AcademicCoreFixture();
        f.AddProgram(ProgramStatus.Completed);
        await Assert.ThrowsAsync<ConflictException>(() => new CreateCourseCommandHandler(f.Db.Object).Handle(Command(), default));
        Assert.Empty(f.Courses);
        f.NotSaved();
    }

    [Fact]
    public async Task Validate_WhenNameEmpty_ReturnsNameError()
    {
        var result = await new CreateCourseCommandValidator().ValidateAsync(Command() with { Name = "" });
        Assert.False(result.IsValid);
        Assert.Contains(result.Errors, e => e.PropertyName == "Name");
    }

    [Fact]
    public async Task Validate_WhenGoalHas500Characters_AcceptsBoundary()
    {
        var result = await new CreateCourseCommandValidator().ValidateAsync(Command() with { Goal = new string('a', 500) });
        Assert.True(result.IsValid);
        Assert.Empty(result.Errors);
    }

    [Fact]
    public async Task Validate_WhenGoalHas501Characters_ReturnsGoalError()
    {
        var result = await new CreateCourseCommandValidator().ValidateAsync(Command() with { Goal = new string('a', 501) });
        Assert.False(result.IsValid);
        Assert.Contains(result.Errors, e => e.PropertyName == "Goal");
    }
}
