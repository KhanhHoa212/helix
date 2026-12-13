using Helix.Application.Contracts.Services;

namespace Helix.Application.Features.AiPractice.Common;

/// <summary>The grading rule of a mistake-review set, shared by the check of one answer and the submit of the whole set.</summary>
public static class WorkoutAnswers
{
    /// <summary>
    /// The longest token a set's key may come in. The key holds every question's explanation, so it is longer than one holding only the
    /// answers; ten questions with long explanations stay well below this.
    /// </summary>
    public const int MaxTokenLength = 64_000;

    /// <summary>The longest explanation kept in a key; a longer one is cut, so a set's token stays small.</summary>
    public const int MaxExplanationLength = 1_000;

    /// <summary>Whether <paramref name="optionId"/> is one of the question's right answers (case and spaces aside). No option is wrong.</summary>
    public static bool IsRight(WorkoutAnswerKeyItem question, string? optionId)
    {
        var option = optionId?.Trim();
        return !string.IsNullOrEmpty(option) &&
               question.AcceptedAnswers.Any(a => string.Equals(a.Trim(), option, StringComparison.OrdinalIgnoreCase));
    }
}
