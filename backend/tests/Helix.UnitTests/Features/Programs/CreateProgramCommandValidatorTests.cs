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

    [Fact]
    public void Validate_WhenNameIsNull_ShouldHaveValidationError()
    {
        var command = new CreateProgramCommand(null!, null, null, null, null);

        var result = _validator.Validate(command);

        Assert.False(result.IsValid);
        Assert.Contains(result.Errors, e => e.PropertyName == "Name");
    }

    [Fact]
    public void Validate_WhenNameIsWhitespace_ShouldHaveValidationError()
    {
        var command = new CreateProgramCommand("   ", null, null, null, null);

        var result = _validator.Validate(command);

        Assert.False(result.IsValid);
        Assert.Contains(result.Errors, e => e.PropertyName == "Name");
    }

    [Fact]
    public void Validate_WhenNameHas200Characters_ShouldBeValid()
    {
        var command = new CreateProgramCommand(new string('a', 200), null, new(2026, 9, 1), new(2026, 12, 31), null);

        var result = _validator.Validate(command);

        Assert.True(result.IsValid);
        Assert.Empty(result.Errors);
    }

    [Fact]
    public void Validate_WhenNameHas201Characters_ShouldHaveValidationError()
    {
        var command = new CreateProgramCommand(new string('a', 201), null, null, null, null);

        var result = _validator.Validate(command);

        Assert.False(result.IsValid);
        Assert.Contains(result.Errors, e => e.PropertyName == "Name");
    }

    [Fact]
    public void Validate_WhenDescriptionHas2000Characters_ShouldBeValid()
    {
        var command = new CreateProgramCommand("Valid Program", new string('a', 2000), new(2026, 9, 1), new(2026, 12, 31), null);

        var result = _validator.Validate(command);

        Assert.True(result.IsValid);
        Assert.Empty(result.Errors);
    }

    [Fact]
    public void Validate_WhenDescriptionHas2001Characters_ShouldHaveValidationError()
    {
        var command = new CreateProgramCommand("Valid Program", new string('a', 2001), null, null, null);

        var result = _validator.Validate(command);

        Assert.False(result.IsValid);
        Assert.Contains(result.Errors, e => e.PropertyName == "Description");
    }

    [Fact]
    public void Validate_WhenEndDateEqualsStartDate_ShouldBeValid()
    {
        var date = new DateOnly(2026, 9, 1);
        var command = new CreateProgramCommand("Valid Program", null, date, date, null);

        var result = _validator.Validate(command);

        Assert.True(result.IsValid);
        Assert.Empty(result.Errors);
    }

    [Fact]
    public void Validate_WhenOnlyStartDateIsProvided_ShouldHaveValidationError()
    {
        var command = new CreateProgramCommand("Valid Program", null, new DateOnly(2026, 9, 1), null, null);

        var result = _validator.Validate(command);

        Assert.False(result.IsValid);
        Assert.Contains(result.Errors, e => e.PropertyName == "EndDate");
    }

    [Fact]
    public void Validate_WhenOnlyEndDateIsProvided_ShouldHaveValidationError()
    {
        var command = new CreateProgramCommand("Valid Program", null, null, new DateOnly(2026, 12, 31), null);

        var result = _validator.Validate(command);

        Assert.False(result.IsValid);
        Assert.Contains(result.Errors, e => e.PropertyName == "StartDate");
    }

    [Fact]
    public void Validate_WhenAllOptionalFieldsAreNull_ShouldHaveValidationError()
    {
        var command = new CreateProgramCommand("Valid Program", null, null, null, null);

        var result = _validator.Validate(command);

        Assert.False(result.IsValid);
        Assert.Contains(result.Errors, e => e.PropertyName == "StartDate");
    }

    [Fact]
    public void Validate_WhenSpacesWrapA200CharacterName_ShouldHaveValidationError()
    {
        var name = " " + new string('a', 200) + " ";
        var command = new CreateProgramCommand(name, null, null, null, null);

        var result = _validator.Validate(command);

        Assert.Equal(202, name.Length);
        Assert.Equal(200, name.Trim().Length);
        Assert.False(result.IsValid);
        Assert.Contains(result.Errors, e => e.PropertyName == "Name");
    }
}
