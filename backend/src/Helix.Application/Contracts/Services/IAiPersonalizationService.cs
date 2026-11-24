using Helix.Application.Features.AiFeedback.DTOs;
using Helix.Application.Features.AiPractice.DTOs;
using Helix.Application.Features.DictationPractice.DTOs;
using Helix.Application.Features.Exercises.DTOs;

namespace Helix.Application.Contracts.Services;

public interface IAiPersonalizationService
{
    /// <summary>
    /// Transcribes and answers one learner turn. When <paramref name="onReplyReady"/> is given the
    /// answer is streamed and the callback runs once, as soon as the transcript and reply text are
    /// complete (before the feedback is written), so the reply can be spoken early.
    /// </summary>
    Task<GeminiRoleplayEvaluationResult> EvaluateAndReplyTurnAsync(
        AiRoleplayPromptContext context,
        string? studentText,
        byte[]? audioBytes,
        string? audioMimeType,
        Func<AiTurnPreviewDto, CancellationToken, Task>? onReplyReady = null,
        CancellationToken cancellationToken = default);

    Task<GeminiSessionSummaryResult> AnalyzeSessionSummaryAsync(
        AiRoleplayPromptContext context,
        IReadOnlyList<(string Role, string Content, AiTurnFeedbackDto? Feedback)> allTurns,
        CancellationToken cancellationToken = default);

    Task<IReadOnlyList<AiWorkoutQuestionDto>> GenerateMistakeWorkoutAsync(
        StudentAiContextSummaryDto context,
        string mode,
        IReadOnlyList<AiRecordedMistakeItem> targetMistakes,
        CancellationToken cancellationToken = default);
    Task<GeneratedDictationDeckResult> GenerateDictationDeckAsync(
        StudentAiContextSummaryDto context,
        string topic,
        string cefrLevel,
        int sentenceCount,
        CancellationToken cancellationToken = default);

    Task<QuestionExplanationDto> GenerateQuestionExplanationAsync(
        string questionKind,
        string prompt,
        string context,
        IReadOnlyList<ExerciseOptionDto> options,
        IReadOnlyList<string> acceptedAnswers,
        string skillAreaName,
        string? assignmentInstructions,
        string language,
        CancellationToken cancellationToken = default);

    Task<EssaySubmissionFeedbackDto> AnalyzeEssaySubmissionAsync(
        string questionPrompt,
        string questionContext,
        string studentAnswer,
        decimal maxPoints,
        string skillAreaName,
        string? scoringGuide,
        IReadOnlyList<string>? keyExpectedPoints,
        string language,
        CancellationToken cancellationToken = default);

    Task<string> GenerateMisconceptionNoteAsync(
        string questionPrompt,
        string studentOptionText,
        string correctOptionText,
        string? approvedExplanation,
        CancellationToken cancellationToken = default);
}
