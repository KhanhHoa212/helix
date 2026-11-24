using System.Text.Json;
using FluentValidation;

namespace Helix.Application.Features.StudentProfile.Commands.UpdateProfile;

public class UpdateProfileCommandValidator : AbstractValidator<UpdateProfileCommand>
{
    public UpdateProfileCommandValidator()
    {
        RuleFor(x => x.LearningGoals)
            .MaximumLength(1000).WithMessage("Learning goals must not exceed 1000 characters.");

        // Optional since 2026-11-24: the goals card on the proficiency page lets a student choose no skill at all.
        RuleFor(x => x.TargetSkills)
            .Must(BeValidSkillSelectionShape)
            .When(x => !string.IsNullOrWhiteSpace(x.TargetSkills))
            .WithMessage("Target skills must be a JSON array of skill IDs (e.g. [1,2]) or skill names with 0-10 items. Skill existence is verified against skill_areas.");
    }

    private static bool BeValidSkillSelectionShape(string? raw)
    {
        if (string.IsNullOrWhiteSpace(raw)) return false;
        try
        {
            using var doc = JsonDocument.Parse(raw);
            if (doc.RootElement.ValueKind != JsonValueKind.Array) return false;
            var count = 0;
            foreach (var el in doc.RootElement.EnumerateArray())
            {
                if (++count > 10) return false;
                var valid = el.ValueKind switch
                {
                    JsonValueKind.Number => el.TryGetInt32(out var id) && id > 0,
                    JsonValueKind.String => !string.IsNullOrWhiteSpace(el.GetString()),
                    _ => false
                };
                if (!valid) return false;
            }
            return true;
        }
        catch (JsonException)
        {
            return false;
        }
    }
}
