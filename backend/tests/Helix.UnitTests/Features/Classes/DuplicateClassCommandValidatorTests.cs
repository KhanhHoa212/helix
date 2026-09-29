using Helix.Application.Features.Classes.Commands.DuplicateClass;

namespace Helix.UnitTests.Features.Classes;

public class DuplicateClassCommandValidatorTests
{
    private readonly DuplicateClassCommandValidator _validator = new();

    [Fact]
    public void Validate_WithValidCommand_HasNoValidationErrors()
    {
        var result = _validator.Validate(new DuplicateClassCommand(1, 2, "Copied class", true, true, true));

        Assert.True(result.IsValid);
    }

    [Theory]
    [InlineData(0, 2, "Copied class")]
    [InlineData(1, 0, "Copied class")]
    [InlineData(1, 2, "")]
    [InlineData(1, 2, "   ")]
    public void Validate_WithInvalidRequiredValues_HasValidationErrors(
        long sourceClassId,
        long targetCourseId,
        string newName)
    {
        var result = _validator.Validate(
            new DuplicateClassCommand(sourceClassId, targetCourseId, newName, false, false, false));

        Assert.False(result.IsValid);
    }

    [Fact]
    public void Validate_WhenNameExceedsMaximumLength_HasNameValidationError()
    {
        var result = _validator.Validate(
            new DuplicateClassCommand(1, 2, new string('a', 201), false, false, false));

        Assert.Contains(result.Errors, error => error.PropertyName == "NewName");
    }
}
