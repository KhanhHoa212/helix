using Helix.Application.Features.Assignments.DTOs;
using Helix.Domain.Entities;

namespace Helix.Application.Features.Assignments;

internal static class AssignmentMapping
{
    public static AssignmentDto ToDto(Assignment assignment, string className, string skillAreaName, DateTimeOffset now) => new(
        assignment.Id,
        assignment.ClassId,
        className,
        assignment.Title,
        assignment.Instructions,
        assignment.SkillAreaId,
        skillAreaName,
        assignment.Deadline,
        assignment.MaxScore,
        assignment.Status,
        now > assignment.Deadline,
        assignment.AllowLateSubmission,
        assignment.LatePenaltyPercent,
        assignment.AllowResubmission,
        assignment.MaxResubmissionCount,
        assignment.MaxSubmissionFiles,
        assignment.CreatedAt,
        assignment.UpdatedAt);
}
