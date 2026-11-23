using Helix.Application.Common.Security;
using Helix.Application.Features.Grades.DTOs;
using MediatR;

namespace Helix.Application.Features.Grades.Commands.ReturnGrade;

public record ReturnGradeCommand(
    long SubmissionId,
    DateTimeOffset ExpectedSubmissionUpdatedAt) : IRequest<GradeDto>, IAuditableCommand
{
    public string AuditAction => "Grade.Returned";
    public string AuditEntityType => "Class";
    public string? AuditEntityId => null;
}
