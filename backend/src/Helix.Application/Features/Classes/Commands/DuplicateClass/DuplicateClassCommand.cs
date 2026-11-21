using Helix.Application.Common.Security;
using Helix.Application.Features.Classes.DTOs;
using MediatR;

namespace Helix.Application.Features.Classes.Commands.DuplicateClass;

public record DuplicateClassCommand(
    long SourceClassId,
    long TargetCourseId,
    string NewName,
    bool CopyWeeklySchedule,
    bool CopyAssignments,
    bool CopyMaterials
) : IRequest<DuplicateClassResult>, IAuditableCommand
{
    public string AuditAction => "Class.Duplicated";
    public string AuditEntityType => "Class";
    public string AuditEntityId => SourceClassId.ToString();
    public string AuditDetails => $"Source #{SourceClassId} → course #{TargetCourseId} \"{NewName}\". Schedule={CopyWeeklySchedule}, Assignments={CopyAssignments}, Materials={CopyMaterials}";
}
