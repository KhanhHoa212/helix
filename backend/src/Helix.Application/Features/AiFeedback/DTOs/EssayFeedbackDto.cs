namespace Helix.Application.Features.AiFeedback.DTOs;

/// <summary>
/// AI-suggested provisional grading and pedagogical feedback for an essay/open-ended answer.
/// </summary>
public record EssaySubmissionFeedbackDto(
    decimal SuggestedPoints,
    string EvaluationSummary,
    IReadOnlyList<string> GrammarIssues,
    IReadOnlyList<string> VocabularyNotes,
    IReadOnlyList<string> Strengths,
    IReadOnlyList<string> Improvements,
    string? ContentAnalysis = null
);

