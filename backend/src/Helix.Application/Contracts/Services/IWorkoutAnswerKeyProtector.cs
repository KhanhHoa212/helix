namespace Helix.Application.Contracts.Services;

/// <param name="QuestionId">The question's id within its set.</param>
/// <param name="MistakeId">The recorded mistake the question reviews, or null for a general question.</param>
/// <param name="AcceptedAnswers">The option ids that are right.</param>
/// <param name="Explanation">Why, shown once the question is answered. The browser gets it only from a check.</param>
public sealed record WorkoutAnswerKeyItem(string QuestionId, string? MistakeId, IReadOnlyList<string> AcceptedAnswers, string? Explanation = null);

/// <summary>The right answers of one mistake-review set, for the student it was written for.</summary>
/// <param name="WorkoutId">Names the set, so its answers change the student's mistakes once only.</param>
public sealed record WorkoutAnswerKey(string WorkoutId, long StudentId, IReadOnlyList<WorkoutAnswerKeyItem> Questions);

/// <summary>
/// A mistake-review set is written fresh by the AI each time and is not saved. Its answer key travels with it as an encrypted,
/// signed, time-limited token, so the server grades the answers itself instead of believing what the browser says was right.
/// </summary>
public interface IWorkoutAnswerKeyProtector
{
    string Protect(WorkoutAnswerKey key);

    /// <summary>The key, or null when the token is not one of ours, was changed, or has expired.</summary>
    WorkoutAnswerKey? Unprotect(string token);
}
