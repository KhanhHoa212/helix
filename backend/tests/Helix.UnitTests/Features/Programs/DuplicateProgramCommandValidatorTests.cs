using Helix.Application.Features.Programs.Commands.DuplicateProgram;

namespace Helix.UnitTests.Features.Programs;

public class DuplicateProgramCommandValidatorTests
{
    private readonly DuplicateProgramCommandValidator _validator = new();

    [Fact]
    public async Task Validate_WithValidHierarchyOptions_Succeeds()
    {
        var result = await _validator.ValidateAsync(
            new DuplicateProgramCommand(1, "Copied program", true, true, true, true, true));

        Assert.True(result.IsValid);
    }

    [Fact]
    public async Task Validate_WhenNameOrIdentifierIsInvalid_Fails()
    {
        var result = await _validator.ValidateAsync(
            new DuplicateProgramCommand(0, "   ", false, false, false, false, false));

        Assert.Contains(result.Errors, error => error.PropertyName == "SourceProgramId");
        Assert.Contains(result.Errors, error => error.PropertyName == "NewName");
    }

    [Fact]
    public async Task Validate_WhenClassesRequestedWithoutCourses_Fails()
    {
        var result = await _validator.ValidateAsync(
            new DuplicateProgramCommand(1, "Copied program", false, true, false, false, false));

        Assert.Contains(result.Errors, error => error.PropertyName == "CopyClassTemplates");
    }

    [Theory]
    [InlineData(true, false, false, "CopyWeeklySchedules")]
    [InlineData(false, true, false, "CopyAssignments")]
    [InlineData(false, false, true, "CopyMaterials")]
    public async Task Validate_WhenClassContentRequestedWithoutClasses_Fails(
        bool copySchedules,
        bool copyAssignments,
        bool copyMaterials,
        string expectedProperty)
    {
        var result = await _validator.ValidateAsync(
            new DuplicateProgramCommand(
                1,
                "Copied program",
                true,
                false,
                copySchedules,
                copyAssignments,
                copyMaterials));

        Assert.Contains(result.Errors, error => error.PropertyName == expectedProperty);
    }
}
