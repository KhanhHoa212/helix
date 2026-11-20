namespace Helix.Application.Contracts.Services;

public sealed record ListeningAnswerKeyItem(string QuestionId, int CorrectIndex);

/// <summary>The right answers of one quiz, for the student it was written for.</summary>
public sealed record ListeningAnswerKey(
    string VideoId,
    long? StudentId,
    string CefrLevel,
    IReadOnlyList<ListeningAnswerKeyItem> Answers);

/// <summary>
/// Listening quizzes are written fresh each time a student starts a video and are not saved. The answer key travels
/// with the quiz as an encrypted, signed, time-limited token, so the server can still grade the attempt itself without
/// the browser being able to read or change the answers.
/// </summary>
public interface IListeningAnswerKeyProtector
{
    string Protect(ListeningAnswerKey key);

    /// <summary>The key, or null when the token is not one of ours, was changed, or has expired.</summary>
    ListeningAnswerKey? Unprotect(string token);
}
