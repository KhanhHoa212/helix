using Helix.Application.Features.AiFeedback.DTOs;
using Helix.Application.Features.AiPractice.DTOs;
using Helix.Application.Features.DictationPractice.DTOs;
using Helix.Application.Features.Exercises.DTOs;

namespace Helix.Application.Contracts.Services;

public interface IAiPersonalizationService
{
    Task<GeminiRoleplayEvaluationResult> EvaluateAndReplyTurnAsync(
        AiRoleplayPromptContext context,
        string? studentText,
        byte[]? audioBytes,
        string? audioMimeType,
        CancellationToken cancellationToken = default);

    /// <summary>
    /// Writes comprehension questions about a video from its numbered transcript sentences.
    /// The result is unchecked: callers must validate it.
    /// </summary>
    Task<IReadOnlyList<GeneratedListeningQuestion>> GenerateListeningQuizAsync(
        string videoTitle,
        IReadOnlyList<TranscriptSentenceDto> sentences,
        int questionCount,
        CancellationToken cancellationToken = default);

    /// <summary>
    /// A strict second reading of checked questions: says which ones test something meaningful,
    /// have exactly one right answer and need listening to answer.
    /// </summary>
    Task<IReadOnlyList<ListeningQuestionReview>> ReviewListeningQuizAsync(
        string videoTitle,
        IReadOnlyList<TranscriptSentenceDto> sentences,
        IReadOnlyList<ListeningQuizQuestionDto> questions,
        CancellationToken cancellationToken = default);

    Task<IReadOnlyList<AiWorkoutQuestionDto>> GenerateSkillWorkoutAsync(
        StudentAiContextSummaryDto context,
        string targetSkillName,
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
        CancellationToken cancellationToken = default);

    Task<EssaySubmissionFeedbackDto> AnalyzeEssaySubmissionAsync(
        string questionPrompt,
        string questionContext,
        string studentAnswer,
        decimal maxPoints,
        string skillAreaName,
        string? scoringGuide,
        IReadOnlyList<string>? keyExpectedPoints,
        CancellationToken cancellationToken = default);

    Task<string> GenerateMisconceptionNoteAsync(
        string questionPrompt,
        string studentOptionText,
        string correctOptionText,
        string? approvedExplanation,
        CancellationToken cancellationToken = default);

    string EffectiveFeedbackModel { get; }
}
