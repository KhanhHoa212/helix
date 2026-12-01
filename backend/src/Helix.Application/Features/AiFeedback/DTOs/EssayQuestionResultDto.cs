namespace Helix.Application.Features.AiFeedback.DTOs;

/// <summary>
/// Breakdown of AI evaluation results for an individual essay question in a student submission.
/// </summary>
public record EssayQuestionResultDto(
    string QuestionId,
    decimal? SuggestedPoints,
    decimal MaxPoints,
    string EvaluationSummary,
    IReadOnlyList<string> GrammarIssues,
    IReadOnlyList<string> VocabularyNotes,
    IReadOnlyList<string> Strengths,
    IReadOnlyList<string> Improvements,
    string? ContentAnalysis = null,
    IReadOnlyList<EssayErrorDto>? Errors = null,
    EssayCriteriaDto? Criteria = null
);

