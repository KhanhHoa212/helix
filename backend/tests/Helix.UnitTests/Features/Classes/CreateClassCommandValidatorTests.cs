using Helix.Application.Features.Classes.Commands.CreateClass;

namespace Helix.UnitTests.Features.Classes;

public class CreateClassCommandValidatorTests
{
    private readonly CreateClassCommandValidator _validator = new();

    [Fact]
    public void Validate_WhenCapacityIsZeroOrNegative_ShouldHaveValidationError()
    {
        // Arrange
        var command = new CreateClassCommand(1, "Class Name", Capacity: 0);

        // Act
        var result = _validator.Validate(command);

        // Assert (BR-09: Capacity must be > 0)
        Assert.False(result.IsValid);
        Assert.Contains(result.Errors, e => e.PropertyName == "Capacity");
    }

    [Fact]
    public void Validate_WhenNameIsEmpty_ShouldHaveValidationError()
    {
        // Arrange
        var command = new CreateClassCommand(1, "", Capacity: 30);

        // Act
        var result = _validator.Validate(command);

        // Assert
        Assert.False(result.IsValid);
        Assert.Contains(result.Errors, e => e.PropertyName == "Name");
    }

    [Fact]
    public void Validate_WhenValidCommand_ShouldNotHaveValidationErrors()
    {
        // Arrange
        var command = new CreateClassCommand(1, "Class A1", Capacity: 30, StartDate: new(2026, 9, 1), EndDate: new(2026, 12, 31));

        // Act
        var result = _validator.Validate(command);

        // Assert
        Assert.True(result.IsValid);
        Assert.Empty(result.Errors);
    }
}
