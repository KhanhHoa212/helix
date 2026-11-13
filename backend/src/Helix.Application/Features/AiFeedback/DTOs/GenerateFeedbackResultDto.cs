namespace Helix.Application.Features.AiFeedback.DTOs;

public record GenerateFeedbackResultDto(
    int QuestionsGenerated,
    int QuestionsSkipped,
    IReadOnlyList<string> GeneratedQuestionIds,
    IReadOnlyList<string> SkippedQuestionIds,
    IReadOnlyList<string> FailedQuestionIds,
    IReadOnlyDictionary<string, string>? FailureReasons = null
);
