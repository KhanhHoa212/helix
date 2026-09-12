using Helix.Application.Features.Programs.Commands.CreateProgram;

namespace Helix.UnitTests.Features.Programs;

public class CreateProgramCommandValidatorTests
{
    private readonly CreateProgramCommandValidator _validator = new();

    [Fact]
    public void Validate_WhenNameIsEmpty_ShouldHaveValidationError()
    {
        // Arrange
        var command = new CreateProgramCommand("", "Description", null, null, null);

        // Act
        var result = _validator.Validate(command);

        // Assert
        Assert.False(result.IsValid);
        Assert.Contains(result.Errors, e => e.PropertyName == "Name");
    }

    [Fact]
    public void Validate_WhenEndDateBeforeStartDate_ShouldHaveValidationError()
    {
        // Arrange
        var command = new CreateProgramCommand(
            "Valid Program",
            null,
            new DateOnly(2026, 12, 31),
            new DateOnly(2026, 1, 1),
            null
        );

        // Act
        var result = _validator.Validate(command);

        // Assert
        Assert.False(result.IsValid);
        Assert.Contains(result.Errors, e => e.PropertyName == "EndDate");
    }

    [Fact]
    public void Validate_WhenValidCommand_ShouldNotHaveValidationErrors()
    {
        // Arrange
        var command = new CreateProgramCommand(
            "Valid Program",
            "Valid Description",
            new DateOnly(2026, 9, 1),
            new DateOnly(2026, 12, 31),
            "https://hopeschool.edu.vn"
        );

        // Act
        var result = _validator.Validate(command);

        // Assert
        Assert.True(result.IsValid);
        Assert.Empty(result.Errors);
    }
}
