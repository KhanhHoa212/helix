using Helix.Application.Features.AiPractice.DTOs;

namespace Helix.Application.Contracts.Services;

/// <summary>
/// Writes the questions of the AI practice set built from the student's recorded mistakes. Text in, questions
/// out, so the provider behind it is a setting (<c>Ai:PracticeProvider</c>). Everything else in AI Practice (speaking turns, session
/// summaries, listening quizzes) stays in <see cref="IAiPersonalizationService"/>: it sends the student's speech.
/// A failure surfaces as <c>ConflictException</c> or <c>AiQuotaExceededException</c> with a message meant for the student.
/// </summary>
public interface IPracticeQuestionGenerator
{
    Task<IReadOnlyList<AiWorkoutQuestionDto>> GenerateMistakeWorkoutAsync(
        StudentAiContextSummaryDto context,
        string mode,
        IReadOnlyList<AiRecordedMistakeItem> targetMistakes,
        CancellationToken cancellationToken = default);
}
