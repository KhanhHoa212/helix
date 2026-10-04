using System.Text.Json;
using Helix.Application.Common.Exceptions;
using Helix.Application.Features.Exercises;
using Helix.Application.Features.Exercises.DTOs;

namespace Helix.Application.Features.ExerciseTemplates;

internal static class ExerciseTemplateDraft
{
    public static ExerciseDraftDto Parse(string? json)
    {
        try
        {
            var draft = ExerciseJson.Draft(json);
            if (!ExerciseRules.IsBoundedDraft(draft))
                throw new ValidationException("DraftJson", "Invalid or oversized exercise draft.");
            return draft;
        }
        catch (JsonException)
        {
            throw new ValidationException("DraftJson", "The exercise draft is not valid JSON.");
        }
        catch (InvalidOperationException)
        {
            throw new ValidationException("DraftJson", "The exercise draft cannot be empty.");
        }
    }
}
