using Helix.Application.Common.Security;
using Helix.Application.Features.Grades.DTOs;
using MediatR;

namespace Helix.Application.Features.Grades.Commands.GradeSubmission;

public record GradeSubmissionCommand(
    long SubmissionId,
    decimal Score,
    string Feedback,
    string? ChangeReason,
    DateTimeOffset ExpectedSubmissionUpdatedAt) : IRequest<GradeDto>, IAuditableCommand
{
    public string AuditAction => "Grade.Graded";
    // Entity is the class (enriched by the handler) so the audit row links to it.
    public string AuditEntityType => "Class";
    public string? AuditEntityId => null;
}
