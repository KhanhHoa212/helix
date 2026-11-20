using Helix.Application.Features.AiPractice.DTOs;

namespace Helix.Application.Contracts.Services;

/// <summary>
/// The AI that writes listening comprehension questions from a video's transcript, pitched at the student's CEFR level.
/// </summary>
public interface IListeningQuizWriter
{
    /// <summary>
    /// Writes comprehension questions from the numbered transcript sentences, avoiding <paramref name="avoidQuestions"/>
    /// (the student's last try). The result is unchecked: callers must validate it.
    /// </summary>
    Task<IReadOnlyList<GeneratedListeningQuestion>> GenerateAsync(
        string videoTitle,
        IReadOnlyList<TranscriptSentenceDto> sentences,
        int questionCount,
        string cefrLevel,
        IReadOnlyList<string> avoidQuestions,
        CancellationToken cancellationToken = default);

    /// <summary>
    /// A strict second reading of checked questions: says which ones test something meaningful, have exactly one right
    /// answer, need listening to answer and suit the level.
    /// </summary>
    Task<IReadOnlyList<ListeningQuestionReview>> ReviewAsync(
        string videoTitle,
        IReadOnlyList<TranscriptSentenceDto> sentences,
        IReadOnlyList<ListeningQuizQuestionDto> questions,
        string cefrLevel,
        CancellationToken cancellationToken = default);
}
