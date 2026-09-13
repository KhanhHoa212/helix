using Helix.Application.Features.StudentProfile.Commands.UpdateProfile;

namespace Helix.UnitTests.Features.StudentProfile;

public class UpdateProfileCommandValidatorTests
{
    private readonly UpdateProfileCommandValidator _validator = new();

    private static UpdateProfileCommand CreateCommand(
        string preferredSchedule = "[\"Tối 2-4-6\"]",
        string? learningGoals = "Mục tiêu học tập dài hơn mười ký tự để đạt yêu cầu.",
        string? selfAssessedLevel = "A1",
        string? targetSkills = "[1,2]",
        string? deviceAvailability = "[\"Laptop\"]")
    {
        return new UpdateProfileCommand(
            preferredSchedule,
            learningGoals,
            selfAssessedLevel,
            targetSkills,
            deviceAvailability);
    }

    [Fact]
    public void Validate_WithValidLookupIds_Succeeds()
    {
        // Arrange
        var command = CreateCommand();

        // Act
        var result = _validator.Validate(command);

        // Assert
        Assert.True(result.IsValid);
    }

    [Fact]
    public void Validate_WithLegacySkillNames_SucceedsShapeCheck()
    {
        // Arrange — legacy payloads stored skill names; shape check must still pass
        // (existence against skill_areas is verified in the handler).
        var command = CreateCommand(targetSkills: "[\"Listening\",\"Speaking\"]");

        // Act
        var result = _validator.Validate(command);

        // Assert
        Assert.True(result.IsValid);
    }

    [Fact]
    public void Validate_WhenScheduleUnknown_Fails()
    {
        // Arrange
        var command = CreateCommand(preferredSchedule: "[\"Lịch không tồn tại\"]");

        // Act
        var result = _validator.Validate(command);

        // Assert
        Assert.False(result.IsValid);
        Assert.Contains(result.Errors, e => e.PropertyName == nameof(UpdateProfileCommand.PreferredSchedule));
    }

    [Fact]
    public void Validate_WhenLevelUnknown_Fails()
    {
        // Arrange
        var command = CreateCommand(selfAssessedLevel: "Z9");

        // Act
        var result = _validator.Validate(command);

        // Assert
        Assert.False(result.IsValid);
        Assert.Contains(result.Errors, e => e.PropertyName == nameof(UpdateProfileCommand.SelfAssessedLevel));
    }

    [Fact]
    public void Validate_WhenLevelEmpty_AllowsPartialSave()
    {
        // Arrange — partial save keeps IsCompleted=false; level may be filled later.
        var command = CreateCommand(selfAssessedLevel: null);

        // Act
        var result = _validator.Validate(command);

        // Assert
        Assert.True(result.IsValid);
    }

    [Fact]
    public void Validate_WhenDeviceUnknown_Fails()
    {
        // Arrange
        var command = CreateCommand(deviceAvailability: "[\"Máy tính bảng lạ\"]");

        // Act
        var result = _validator.Validate(command);

        // Assert
        Assert.False(result.IsValid);
        Assert.Contains(result.Errors, e => e.PropertyName == nameof(UpdateProfileCommand.DeviceAvailability));
    }

    [Fact]
    public void Validate_WhenSkillShapeInvalid_Fails()
    {
        // Arrange
        var command = CreateCommand(targetSkills: "not-json");

        // Act
        var result = _validator.Validate(command);

        // Assert
        Assert.False(result.IsValid);
        Assert.Contains(result.Errors, e => e.PropertyName == nameof(UpdateProfileCommand.TargetSkills));
    }

    [Fact]
    public void Validate_WhenSkillArrayEmpty_Fails()
    {
        // Arrange
        var command = CreateCommand(targetSkills: "[]");

        // Act
        var result = _validator.Validate(command);

        // Assert
        Assert.False(result.IsValid);
    }
}
