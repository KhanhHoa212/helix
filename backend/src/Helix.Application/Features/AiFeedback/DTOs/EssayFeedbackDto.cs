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
    string? ContentAnalysis = null,
    IReadOnlyList<EssayErrorDto>? Errors = null,
    EssayCriteriaDto? Criteria = null
);

/// <summary>One concrete mistake in the student's text. <see cref="Original"/> is copied verbatim from the answer.</summary>
public record EssayErrorDto(
    string Original,
    string Correction,
    string Explanation,
    int? StartIndex = null,
    int? EndIndex = null);

/// <summary>Four short Vietnamese ratings (for example "Tốt", "Khá", "4 lỗi").</summary>
public record EssayCriteriaDto(string Content, string Grammar, string Vocabulary, string Organization);

