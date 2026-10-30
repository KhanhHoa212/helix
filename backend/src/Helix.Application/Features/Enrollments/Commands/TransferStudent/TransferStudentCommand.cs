using Helix.Application.Common.Security;
using MediatR;

namespace Helix.Application.Features.Enrollments.Commands.TransferStudent;

public record TransferStudentCommand(long StudentId, long SourceClassId, long TargetClassId)
    : IRequest<Unit>, IAuditableCommand
{
    public string AuditAction => "Enrollment.Transferred";
    public string AuditEntityType => "Class";
    public string AuditEntityId => SourceClassId.ToString();
    public string AuditDetails => $"Student #{StudentId} transferred from class #{SourceClassId} to class #{TargetClassId}.";
}
