using Helix.Application.Features.AiFeedback.DTOs;
using Helix.Application.Features.Exercises.DTOs;

namespace Helix.Application.Contracts.Services;

/// <summary>
/// Mentor-facing assignment AI feedback: per-question explanations and grading guides, and the
/// provisional evaluation of essay answers. Text in, JSON out, so it runs on the provider chosen by
/// Gemini, the same provider as AI Practice.
/// <para>
/// Failures surface as <c>ConflictException</c> or <c>AiQuotaExceededException</c> with a
/// user-facing message; cancellation of the caller's token propagates as
/// <see cref="OperationCanceledException"/>.
/// </para>
/// </summary>
public interface IAiFeedbackService
{
    /// <summary>Model id recorded with each generated feedback (audit of which model wrote it).</summary>
    string EffectiveFeedbackModel { get; }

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

    /// <summary>The suggested points are always within [0, <paramref name="maxPoints"/>].</summary>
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
}
