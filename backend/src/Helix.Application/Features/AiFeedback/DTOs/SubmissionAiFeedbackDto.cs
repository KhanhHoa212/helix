using Helix.Domain.Enums;

namespace Helix.Application.Features.AiFeedback.DTOs;

/// <summary>
/// Student and Mentor view of the AI-generated feedback and provisional score for a submission.
/// </summary>
public record SubmissionAiFeedbackDto(
    long SubmissionId,
    AiFeedbackGenerationStatus GenerationStatus,
    decimal? SuggestedScore,
    string? OverallFeedback,
    string? PerQuestionJson,
    string? AiModel,
    string? FailureReason,
    DateTimeOffset? GeneratedAt,
    bool IsAiProvisional,
    decimal? MentorGrade = null
);

