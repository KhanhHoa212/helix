using Helix.Application.Features.Courses.Commands.DuplicateCourse;

namespace Helix.UnitTests.Features.Courses;

public class DuplicateCourseCommandValidatorTests
{
    private readonly DuplicateCourseCommandValidator _validator = new();

    [Fact]
    public async Task Validate_WithValidCommand_Succeeds()
    {
        var result = await _validator.ValidateAsync(
            new DuplicateCourseCommand(1, 2, "Copied course", true, true, true, true));

        Assert.True(result.IsValid);
    }

    [Fact]
    public async Task Validate_WhenNameIsWhitespace_Fails()
    {
        var result = await _validator.ValidateAsync(
            new DuplicateCourseCommand(1, 2, "   ", false, false, false, false));

        Assert.False(result.IsValid);
        Assert.Contains(result.Errors, error => error.PropertyName == "NewName");
    }

    [Fact]
    public async Task Validate_WhenIdentifiersAreInvalid_Fails()
    {
        var result = await _validator.ValidateAsync(
            new DuplicateCourseCommand(0, 0, "Copied course", false, false, false, false));

        Assert.Contains(result.Errors, error => error.PropertyName == "SourceCourseId");
        Assert.Contains(result.Errors, error => error.PropertyName == "TargetProgramId");
    }

    [Fact]
    public async Task Validate_WhenSchedulesRequestedWithoutClasses_Fails()
    {
        var result = await _validator.ValidateAsync(
            new DuplicateCourseCommand(1, 2, "Copied course", false, true, false, false));

        Assert.False(result.IsValid);
        Assert.Contains(result.Errors, error => error.PropertyName == "CopyWeeklySchedules");
    }

    [Theory]
    [InlineData(true, false, "CopyAssignments")]
    [InlineData(false, true, "CopyMaterials")]
    public async Task Validate_WhenClassContentRequestedWithoutClasses_Fails(
        bool copyAssignments,
        bool copyMaterials,
        string expectedProperty)
    {
        var result = await _validator.ValidateAsync(
            new DuplicateCourseCommand(
                1,
                2,
                "Copied course",
                false,
                false,
                copyAssignments,
                copyMaterials));

        Assert.False(result.IsValid);
        Assert.Contains(result.Errors, error => error.PropertyName == expectedProperty);
    }
}
