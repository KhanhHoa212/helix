using Helix.Application.Features.Courses.Commands.CreateCourse;
using Helix.Domain.Enums;

namespace Helix.UnitTests.Features.Courses;

public class CreateCourseCommandValidatorTests
{
    private readonly CreateCourseCommandValidator _validator = new();

    [Fact]
    public void Validate_WhenNameIsEmpty_ShouldHaveValidationError()
    {
        // Arrange
        var command = new CreateCourseCommand(1, "", CourseLevel.Beginner, null, null);

        // Act
        var result = _validator.Validate(command);

        // Assert
        Assert.False(result.IsValid);
        Assert.Contains(result.Errors, e => e.PropertyName == "Name");
    }

    [Fact]
    public void Validate_WhenProgramIdIsZeroOrNegative_ShouldHaveValidationError()
    {
        // Arrange
        var command = new CreateCourseCommand(0, "Valid Name", CourseLevel.Beginner, null, null);

        // Act
        var result = _validator.Validate(command);

        // Assert
        Assert.False(result.IsValid);
        Assert.Contains(result.Errors, e => e.PropertyName == "ProgramId");
    }

    [Fact]
    public void Validate_WhenValidCommand_ShouldNotHaveValidationErrors()
    {
        // Arrange
        var command = new CreateCourseCommand(
            1,
            "English Intermediate B1",
            CourseLevel.Intermediate,
            "Improve fluency",
            "Full 12-week course"
        );

        // Act
        var result = _validator.Validate(command);

        // Assert
        Assert.True(result.IsValid);
        Assert.Empty(result.Errors);
    }

    [Theory]
    [InlineData("{\"programId\":1,\"name\":\"Test Course\",\"level\":\"Beginner\"}", CourseLevel.Beginner)]
    [InlineData("{\"programId\":1,\"name\":\"Test Course\",\"level\":\"Elementary\"}", CourseLevel.Elementary)]
    [InlineData("{\"programId\":1,\"name\":\"Test Course\",\"level\":\"Intermediate\"}", CourseLevel.Intermediate)]
    public void JsonDeserialization_WhenLevelIsString_DeserializesCorrectly(string json, CourseLevel expectedLevel)
    {
        var options = new System.Text.Json.JsonSerializerOptions
        {
            PropertyNameCaseInsensitive = true
        };
        options.Converters.Add(new System.Text.Json.Serialization.JsonStringEnumConverter());

        var command = System.Text.Json.JsonSerializer.Deserialize<CreateCourseCommand>(json, options);

        Assert.NotNull(command);
        Assert.Equal(expectedLevel, command.Level);
    }
}
