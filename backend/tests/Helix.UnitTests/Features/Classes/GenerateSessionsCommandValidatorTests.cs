using Helix.Application.Features.Classes.Commands.GenerateSessions;
using Helix.Application.Features.Classes.DTOs;

namespace Helix.UnitTests.Features.Classes;

public class GenerateSessionsCommandValidatorTests
{
    private readonly GenerateSessionsCommandValidator _validator = new();

    [Fact]
    public void Validate_WithStructuredSlotsAndNoLegacyTimes_IsValid()
    {
        // Arrange
        var command = new GenerateSessionsCommand(
            1,
            new DateOnly(2026, 9, 7),
            new DateOnly(2026, 9, 20),
            new List<DayOfWeek>(),
            Slots:
            [
                new ClassScheduleSlotDto(
                    DayOfWeek.Monday,
                    new TimeOnly(18, 0),
                    new TimeOnly(19, 30)),
                new ClassScheduleSlotDto(
                    DayOfWeek.Thursday,
                    new TimeOnly(19, 30),
                    new TimeOnly(21, 0))
            ]);

        // Act
        var result = _validator.Validate(command);

        // Assert
        Assert.True(result.IsValid);
    }

    [Fact]
    public void Validate_WithStructuredSlotEndingBeforeStart_IsInvalid()
    {
        // Arrange
        var command = new GenerateSessionsCommand(
            1,
            new DateOnly(2026, 9, 7),
            new DateOnly(2026, 9, 20),
            new List<DayOfWeek>(),
            Slots:
            [
                new ClassScheduleSlotDto(
                    DayOfWeek.Monday,
                    new TimeOnly(20, 0),
                    new TimeOnly(19, 30))
            ]);

        // Act
        var result = _validator.Validate(command);

        // Assert
        Assert.False(result.IsValid);
        Assert.Contains(result.Errors, error => error.PropertyName.Contains("Slots"));
    }

    [Fact]
    public void Validate_WithoutSlotsOrLegacySchedule_IsInvalid()
    {
        // Arrange
        var command = new GenerateSessionsCommand(
            1,
            new DateOnly(2026, 9, 7),
            new DateOnly(2026, 9, 20),
            new List<DayOfWeek>());

        // Act
        var result = _validator.Validate(command);

        // Assert
        Assert.False(result.IsValid);
        Assert.Contains(result.Errors, error => error.PropertyName == "Slots");
    }
}
