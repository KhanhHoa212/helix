using Helix.Application.Features.StudentProfile.Commands.UpdateProfile;

namespace Helix.UnitTests.Features.StudentProfile;

public class UpdateProfileCommandValidatorTests
{
    private readonly UpdateProfileCommandValidator _validator = new();

    private static UpdateProfileCommand CreateCommand(
        string? learningGoals = "Mục tiêu học tập dài hơn mười ký tự để đạt yêu cầu.",
        string? targetSkills = "[1,2]") => new(learningGoals, targetSkills);

    [Fact]
    public void Validate_WithValidSkillIds_Succeeds()
    {
        Assert.True(_validator.Validate(CreateCommand()).IsValid);
    }

    [Fact]
    public void Validate_WithLegacySkillNames_SucceedsShapeCheck()
    {
        // Legacy payloads stored skill names; the shape check passes and the handler checks they exist.
        Assert.True(_validator.Validate(CreateCommand(targetSkills: "[\"Listening\",\"Speaking\"]")).IsValid);
    }

    [Fact]
    public void Validate_WhenGoalsTooLong_Fails()
    {
        var result = _validator.Validate(CreateCommand(learningGoals: new string('a', 1001)));

        Assert.Contains(result.Errors, e => e.PropertyName == nameof(UpdateProfileCommand.LearningGoals));
    }

    [Fact]
    public void Validate_WhenSkillShapeInvalid_Fails()
    {
        var result = _validator.Validate(CreateCommand(targetSkills: "not-json"));

        Assert.Contains(result.Errors, e => e.PropertyName == nameof(UpdateProfileCommand.TargetSkills));
    }

    [Fact]
    public void Validate_WhenNoSkillIsChosen_Succeeds()
    {
        // Focus skills are optional on the proficiency page's goals card.
        Assert.True(_validator.Validate(CreateCommand(targetSkills: "[]")).IsValid);
        Assert.True(_validator.Validate(CreateCommand(targetSkills: null)).IsValid);
    }

    [Fact]
    public void Validate_WhenMoreThanTenSkills_Fails()
    {
        var result = _validator.Validate(CreateCommand(targetSkills: "[1,2,3,4,5,6,7,8,9,10,11]"));

        Assert.Contains(result.Errors, e => e.PropertyName == nameof(UpdateProfileCommand.TargetSkills));
    }

    [Fact]
    public void Validate_WhenGoalsHaveExactlyOneThousandCharacters_Succeeds()
    {
        Assert.True(_validator.Validate(CreateCommand(learningGoals: new string('a', 1000))).IsValid);
    }

    [Fact]
    public void Validate_WhenExactlyTenSkillsAreSelected_Succeeds()
    {
        Assert.True(_validator.Validate(CreateCommand(targetSkills: "[1,2,3,4,5,6,7,8,9,10]")).IsValid);
    }

    [Theory]
    [InlineData("{\"skillId\":1}")]
    [InlineData("[0]")]
    [InlineData("[-1]")]
    [InlineData("[true]")]
    public void Validate_WithInvalidSkillJson_RejectsTargetSkills(string skills)
    {
        var result = _validator.Validate(CreateCommand(targetSkills: skills));

        Assert.Contains(result.Errors, error => error.PropertyName == nameof(UpdateProfileCommand.TargetSkills));
    }
}
