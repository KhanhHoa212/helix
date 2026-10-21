using Helix.Application.Common.Exceptions;
using Helix.Application.Features.Courses.Commands.UpdateCourse;
using Helix.Domain.Enums;

namespace Helix.UnitTests.Features.AcademicCore;

[Trait("Report", "UT-ACAD-05")]
public class UpdateCourseCoreTests
{
    private static UpdateCourseCommand Command() => new(2, "  Updated Course  ", CourseLevel.Elementary, "  Updated Goal  ", "  Updated Description  ");

    [Fact]
    public async Task Update_WithValidFields_TrimsTextAndPreservesParentAndStatus()
    {
        var f = new AcademicCoreFixture();
        var course = f.AddCourse(CourseStatus.Archived);
        var result = await new UpdateCourseCommandHandler(f.Db.Object).Handle(Command() with { Level = course.Level }, default);
        Assert.Equal("Updated Course", course.Name);
        Assert.Equal("Updated Goal", course.Goal);
        Assert.Equal("Updated Description", course.Description);
        Assert.Equal(CourseLevel.Beginner, course.Level);
        Assert.Equal(1, course.ProgramId);
        Assert.Equal(CourseStatus.Archived, course.Status);
        Assert.Equal(course.Name, result.Name);
        Assert.Equal(course.Status, result.Status);
        f.SavedOnce();
    }

    [Fact]
    public async Task Update_WhenCourseMissing_RejectsWithoutSaving()
    {
        var f = new AcademicCoreFixture();
        await Assert.ThrowsAsync<NotFoundException>(() => new UpdateCourseCommandHandler(f.Db.Object).Handle(Command(), default));
        f.NotSaved();
    }

    [Fact]
    public async Task Update_WithNullOptionalFields_ClearsGoalAndDescription()
    {
        var f = new AcademicCoreFixture();
        var course = f.AddCourse();
        course.Goal = "Old Goal";
        course.Description = "Old Description";
        var result = await new UpdateCourseCommandHandler(f.Db.Object).Handle(Command() with { Goal = null, Description = null }, default);
        Assert.Null(course.Goal);
        Assert.Null(course.Description);
        Assert.Null(result.Goal);
        Assert.Null(result.Description);
        f.SavedOnce();
    }

    [Fact]
    public async Task Validate_WhenLevelUnknown_ReturnsLevelError()
    {
        var result = await new UpdateCourseCommandValidator().ValidateAsync(Command() with { Level = (CourseLevel)999 });
        Assert.False(result.IsValid);
        Assert.Contains(result.Errors, e => e.PropertyName == "Level");
    }

    [Fact]
    public async Task Validate_WhenGoalHas500Characters_AcceptsBoundary()
    {
        var result = await new UpdateCourseCommandValidator().ValidateAsync(Command() with { Goal = new string('a', 500) });
        Assert.True(result.IsValid);
        Assert.Empty(result.Errors);
    }

    [Fact]
    public async Task Validate_WhenGoalHas501Characters_ReturnsGoalError()
    {
        var result = await new UpdateCourseCommandValidator().ValidateAsync(Command() with { Goal = new string('a', 501) });
        Assert.False(result.IsValid);
        Assert.Contains(result.Errors, e => e.PropertyName == "Goal");
    }
}
