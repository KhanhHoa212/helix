using Helix.Application.Contracts.Services;

namespace Helix.UnitTests.TestSupport;

/// <summary>First choices kept in a dictionary, so a handler's use of them can be tested without the memory cache.</summary>
public sealed class FakeWorkoutFirstAnswers : IWorkoutFirstAnswers
{
    public Dictionary<(string WorkoutId, string QuestionId), string> Kept { get; } = [];

    public string Remember(string workoutId, string questionId, string optionId)
    {
        var key = (workoutId, questionId.Trim().ToUpperInvariant());
        if (Kept.TryGetValue(key, out var kept)) return kept;
        Kept[key] = optionId;
        return optionId;
    }

    public string? FirstChoice(string workoutId, string questionId) =>
        Kept.GetValueOrDefault((workoutId, questionId.Trim().ToUpperInvariant()));
}
