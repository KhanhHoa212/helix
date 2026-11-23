using Helix.Application.Common.Security;
using Helix.Application.Features.Assignments.DTOs;
using MediatR;

namespace Helix.Application.Features.Assignments.Commands.CreateAssignment;

public record CreateAssignmentCommand(
    long ClassId,
    string Title,
    string? Instructions,
    int SkillAreaId,
    DateTimeOffset Deadline,
    decimal MaxScore,
    bool AllowLateSubmission,
    decimal LatePenaltyPercent,
    bool AllowResubmission,
    short MaxResubmissionCount,
    short MaxSubmissionFiles,
    long? SessionId = null,
    bool ShowScoreImmediately = true,
    bool ShowFeedbackImmediately = true) : IRequest<AssignmentDto>, IAuditableCommand
{
    public string AuditAction => "Assignment.Created";
    public string AuditEntityType => "Class";
    public string AuditEntityId => ClassId.ToString();
    public string AuditDetails => $"Title: {Title}\nDeadline: {Deadline:yyyy-MM-dd HH:mm} UTC\nMax score: {MaxScore}";
}
