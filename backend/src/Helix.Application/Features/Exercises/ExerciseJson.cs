using System.Text.Json;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Exercises.DTOs;

namespace Helix.Application.Features.Exercises;

public static class ExerciseJson
{
    private static readonly JsonSerializerOptions Options = new(JsonSerializerDefaults.Web);
    public static string Write<T>(T value) => JsonSerializer.Serialize(value, Options);
    public static T Read<T>(string json) => JsonSerializer.Deserialize<T>(json, Options)
        ?? throw new InvalidOperationException("Stored exercise data is empty.");
    public static IReadOnlyList<ExtractedExercisePage> Pages(string? json) =>
        json is null ? [] : Read<List<ExtractedExercisePage>>(json);
    public static ExerciseDraftDto Draft(string? json)
    {
        var draft = json is null ? new ExerciseDraftDto([], [], "") : Read<ExerciseDraftDto>(json);
        return draft with { ReviewedPages = draft.ReviewedPages ?? [], CoverageNotes = draft.CoverageNotes ?? "" };
    }
}
