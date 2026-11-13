using Helix.Application.Features.Assignments.DTOs;
using Helix.Domain.Entities;

namespace Helix.Application.Features.Assignments;

internal static class AssignmentMapping
{
    public static AssignmentDto ToDto(
        Assignment assignment,
        string className,
        string skillAreaName,
        DateTimeOffset now,
        string? sessionTitle = null)
    {
        var isPastDue = assignment.Status == Domain.Enums.AssignmentStatus.Published
            && now >= assignment.Deadline;

        return new AssignmentDto(
            assignment.Id,
            assignment.ClassId,
            className,
            assignment.Title,
            assignment.Instructions,
            assignment.SkillAreaId,
            skillAreaName,
            assignment.Deadline,
            assignment.MaxScore,
            isPastDue ? Domain.Enums.AssignmentStatus.PastDue : assignment.Status,
            isPastDue,
            assignment.AllowLateSubmission,
            assignment.LatePenaltyPercent,
            assignment.AllowResubmission,
            assignment.MaxResubmissionCount,
            assignment.MaxSubmissionFiles,
            assignment.CreatedAt,
            assignment.UpdatedAt,
            HasInteractiveExercise: assignment.Exercise is not null,
            SessionId: assignment.SessionId,
            SessionTitle: sessionTitle ?? assignment.Session?.Title,
            ShowScoreImmediately: assignment.ShowScoreImmediately,
            ShowFeedbackImmediately: assignment.ShowFeedbackImmediately)
            { ScheduledPublishAt = assignment.ScheduledPublishAt, ScheduleFailure = assignment.ScheduleFailure };
    }
}
