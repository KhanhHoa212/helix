namespace Helix.Application.Contracts.Services;

/// <param name="OptionCount">
/// How many options the question has. A chosen option gets a second try only when more than two options are left to
/// choose from (never for the true/false questions of older keys). 0 in keys written before it was kept: four options.
/// </param>
/// <param name="Kind">The question's kind; null in keys written before there were kinds other than choosing an option.</param>
/// <param name="Answers">gap_fill: the missing words; dictation: the sentence.</param>
/// <param name="CorrectOrder">order: the option indices in the order the speaker says them.</param>
public sealed record ListeningAnswerKeyItem(
    string QuestionId,
    int CorrectIndex,
    int OptionCount = 0,
    string? Kind = null,
    IReadOnlyList<string>? Answers = null,
    IReadOnlyList<int>? CorrectOrder = null);

/// <summary>The right answers of one quiz, for the student it was written for.</summary>
/// <param name="QuizId">
/// Unique per written quiz, so one quiz is saved at most once (a second submit returns the first result). Null in keys
/// written before it was kept.
/// </param>
/// <param name="Mode">Null for a quiz; <see cref="DictationMode"/> for a dictation, so neither token is saved as the other.</param>
public sealed record ListeningAnswerKey(
    string VideoId,
    long? StudentId,
    string CefrLevel,
    IReadOnlyList<ListeningAnswerKeyItem> Answers,
    string? QuizId = null,
    string? Mode = null)
{
    /// <summary>The key of a dictation: its items are the sentences to type, saved apart from quizzes.</summary>
    public const string DictationMode = "dictation";
}

/// <summary>
/// Listening quizzes are written fresh each time a student starts a video and are not saved. The answer key travels
/// with the quiz as an encrypted, signed, time-limited token, so the server can still grade the attempt itself without
/// the browser being able to change the answers or the score.
/// </summary>
public interface IListeningAnswerKeyProtector
{
    string Protect(ListeningAnswerKey key);

    /// <summary>The key, or null when the token is not one of ours, was changed, or has expired.</summary>
    ListeningAnswerKey? Unprotect(string token);
}
