using Helix.Domain.Enums;

namespace Helix.Application.Features.AiFeedback.DTOs;

/// <summary>
/// Student and Mentor view of the AI-generated feedback for a submission.
/// <para>
/// Mentor/Admin: <see cref="OverallFeedback"/> and <see cref="PerQuestionJson"/> hold the raw AI
/// output; <see cref="ReleasedOverallFeedback"/>/<see cref="ReleasedPerQuestionJson"/> hold what the
/// student sees once approved.
/// </para>
/// <para>
/// Student: <see cref="OverallFeedback"/>/<see cref="PerQuestionJson"/> hold only the
/// mentor-approved content (null until approved); AI scores are never returned.
/// </para>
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
    decimal? MentorGrade = null,
    AiFeedbackReviewStatus ReviewStatus = AiFeedbackReviewStatus.Pending,
    DateTimeOffset? ReviewedAt = null,
    string? ReviewedByName = null,
    string? ReleasedOverallFeedback = null,
    string? ReleasedPerQuestionJson = null,
    DateTimeOffset? UpdatedAt = null,
    // Language ("vi"/"en") the AI feedback was written in; mentor/admin view only, null for legacy rows.
    string? Language = null
);
