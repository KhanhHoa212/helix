namespace Helix.Application.Features.AiFeedback.DTOs;

/// <summary>
/// AI-generated question explanation and educational guidance for Mentor review.
/// </summary>
public record QuestionExplanationDto(
    string Explanation,
    IReadOnlyDictionary<string, string>? IncorrectOptionExplanations = null,
    string? RelatedKnowledge = null,
    string? CommonMisconceptions = null,
    string? ScoringGuide = null,
    IReadOnlyList<string>? KeyExpectedPoints = null,
    IReadOnlyList<string>? CommonStudentErrors = null,
    string? FeedbackGuidance = null,
    // Natural Vietnamese translation of the question/sentence with the blank filled in (choice questions).
    string? Translation = null
);

