using Helix.Application.Features.Sessions.Commands.CreateSession;

namespace Helix.UnitTests.Features.Sessions;

public class CreateSessionCommandValidatorTests
{
    private readonly CreateSessionCommandValidator _validator = new();

    [Fact]
    public async Task CreateSession_WithValidData_PassesValidation()
    {
        // Arrange
        var command = ValidCommand();

        // Act
        var result = await _validator.ValidateAsync(command);

        // Assert
        Assert.True(result.IsValid);
    }

    [Fact]
    public async Task CreateSession_WhenEndIsNotLaterThanStart_FailsValidation()
    {
        // Arrange
        var command = ValidCommand() with { EndTime = new TimeOnly(9, 0) };

        // Act
        var result = await _validator.ValidateAsync(command);

        // Assert
        Assert.Contains(result.Errors, error => error.PropertyName == nameof(command.EndTime));
    }

    [Fact]
    public async Task CreateSession_WithNonWebMeetingLink_FailsValidation()
    {
        // Arrange
        var command = ValidCommand() with { MeetingLink = "ftp://meet.example.com/room" };

        // Act
        var result = await _validator.ValidateAsync(command);

        // Assert
        Assert.Contains(result.Errors, error => error.PropertyName == nameof(command.MeetingLink));
    }

    [Fact]
    public async Task CreateSession_WithHttpMeetingLink_PassesValidation()
    {
        var command = ValidCommand() with { MeetingLink = "http://meet.example.com/room" };

        var result = await _validator.ValidateAsync(command);

        Assert.DoesNotContain(result.Errors, error => error.PropertyName == nameof(command.MeetingLink));
    }

    [Fact]
    public async Task CreateSession_StartingAtMidnight_PassesValidation()
    {
        // Arrange
        var command = ValidCommand() with
        {
            StartTime = new TimeOnly(0, 0),
            EndTime = new TimeOnly(1, 0)
        };

        // Act
        var result = await _validator.ValidateAsync(command);

        // Assert
        Assert.True(result.IsValid);
    }

    private static CreateSessionCommand ValidCommand() => new(
        10,
        2,
        new DateOnly(2026, 9, 15),
        new TimeOnly(19, 0),
        new TimeOnly(20, 0),
        "https://meet.example.com/room",
        "Lesson 1");
}
