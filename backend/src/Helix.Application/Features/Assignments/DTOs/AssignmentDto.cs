using Helix.Application.Features.Submissions.DTOs;
using Helix.Domain.Enums;

namespace Helix.Application.Features.Assignments.DTOs;

public record AssignmentDto(
    long Id,
    long ClassId,
    string ClassName,
    string Title,
    string? Instructions,
    int SkillAreaId,
    string SkillAreaName,
    DateTimeOffset Deadline,
    decimal MaxScore,
    AssignmentStatus Status,
    bool IsPastDue,
    bool AllowLateSubmission,
    decimal LatePenaltyPercent,
    bool AllowResubmission,
    short MaxResubmissionCount,
    short MaxSubmissionFiles,
    DateTimeOffset CreatedAt,
    DateTimeOffset UpdatedAt,
    SubmissionDto? CurrentSubmission = null,
    bool HasInteractiveExercise = false,
    long? SessionId = null,
    string? SessionTitle = null,
    int? SubmissionCount = null,
    int? PendingGradingCount = null,
    bool ShowScoreImmediately = true,
    bool ShowFeedbackImmediately = true)
{
    public DateTimeOffset? ScheduledPublishAt { get; init; }
    public string? ScheduleFailure { get; init; }
}
