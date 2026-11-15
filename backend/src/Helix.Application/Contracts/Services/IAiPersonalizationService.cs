using Helix.Application.Features.AiPractice.DTOs;
using Helix.Application.Features.DictationPractice.DTOs;

namespace Helix.Application.Contracts.Services;

public interface IAiPersonalizationService
{
    Task<GeminiRoleplayEvaluationResult> EvaluateAndReplyTurnAsync(
        AiRoleplayPromptContext context,
        string? studentText,
        byte[]? audioBytes,
        string? audioMimeType,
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
}
