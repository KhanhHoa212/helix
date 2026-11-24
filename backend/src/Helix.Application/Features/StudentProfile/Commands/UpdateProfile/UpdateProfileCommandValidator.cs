using System.Text.Json;
using FluentValidation;
using Helix.Application.Features.Lookups;

namespace Helix.Application.Features.StudentProfile.Commands.UpdateProfile;

public class UpdateProfileCommandValidator : AbstractValidator<UpdateProfileCommand>
{
    public UpdateProfileCommandValidator()
    {
        RuleFor(x => x.LearningGoals)
            .MaximumLength(1000).WithMessage("Learning goals must not exceed 1000 characters.");

        RuleFor(x => x.SelfAssessedLevel)
            .MaximumLength(50).WithMessage("Self assessed level must not exceed 50 characters.")
            .Must(BeValidLevelOrEmpty)
            .WithMessage("Self assessed level is unknown. Fetch valid options from GET /api/lookups/learning-levels.");

        // Optional since 2026-11-24: the goals card on the proficiency page lets a student choose no skill at all.
        RuleFor(x => x.TargetSkills)
            .Must(BeValidSkillSelectionShape)
            .When(x => !string.IsNullOrWhiteSpace(x.TargetSkills))
            .WithMessage("Target skills must be a JSON array of skill IDs (e.g. [1,2]) or skill names with 0-10 items. Skill existence is verified against skill_areas.");

        RuleFor(x => x.DeviceAvailability)
            .Must(BeValidDeviceSelection)
            .When(x => !string.IsNullOrWhiteSpace(x.DeviceAvailability))
            .WithMessage("Device availability contains unknown values. Fetch valid options from GET /api/lookups/device-options.");
    }

    private static bool BeValidDeviceSelection(string? raw)
    {
        return TryParseStringArray(raw, out var items)
            && items.Count is >= 1 and <= 10
            && items.All(x => LearningProfileLookups.DeviceValues.Contains(x));
    }

    private static bool BeValidLevelOrEmpty(string? level)
    {
        if (string.IsNullOrWhiteSpace(level))
        {
            return true; // Partial save allowed; IsCompleted stays false.
        }

        return LearningProfileLookups.LearningLevelValues.Contains(level);
    }

    private static bool BeValidSkillSelectionShape(string? raw)
    {
        if (string.IsNullOrWhiteSpace(raw))
        {
            return false;
        }

        try
        {
            using var doc = JsonDocument.Parse(raw);
            if (doc.RootElement.ValueKind != JsonValueKind.Array)
            {
                return false;
            }

            var count = 0;
            foreach (var el in doc.RootElement.EnumerateArray())
            {
                count++;
                if (count > 10)
                {
                    return false;
                }

                if (el.ValueKind == JsonValueKind.Number)
                {
                    if (!el.TryGetInt32(out var id) || id <= 0)
                    {
                        return false;
                    }
                }
                else if (el.ValueKind == JsonValueKind.String)
                {
                    if (string.IsNullOrWhiteSpace(el.GetString()))
                    {
                        return false;
                    }
                }
                else
                {
                    return false;
                }
            }

            return true;
        }
        catch (JsonException)
        {
            return false;
        }
    }

    private static bool TryParseStringArray(string? raw, out List<string> items)
    {
        items = [];
        if (string.IsNullOrWhiteSpace(raw))
        {
            return false;
        }

        try
        {
            using var doc = JsonDocument.Parse(raw);
            if (doc.RootElement.ValueKind != JsonValueKind.Array)
            {
                return false;
            }

            foreach (var el in doc.RootElement.EnumerateArray())
            {
                if (el.ValueKind != JsonValueKind.String)
                {
                    return false;
                }

                var value = el.GetString();
                if (string.IsNullOrWhiteSpace(value) || value.Length > 100)
                {
                    return false;
                }

                items.Add(value);
            }

            return true;
        }
        catch (JsonException)
        {
            return false;
        }
    }
}
