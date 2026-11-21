using Helix.Application.Common.Security;
using Helix.Application.Features.Programs.DTOs;
using MediatR;

namespace Helix.Application.Features.Programs.Commands.DuplicateProgram;

public record DuplicateProgramCommand(
    long SourceProgramId,
    string NewName,
    bool CopyCourses,
    bool CopyClassTemplates,
    bool CopyWeeklySchedules,
    bool CopyAssignments,
    bool CopyMaterials
) : IRequest<DuplicateProgramResult>, IAuditableCommand
{
    public string AuditAction => "Program.Duplicated";
    public string AuditEntityType => "Program";
    public string AuditEntityId => SourceProgramId.ToString();
    public string AuditDetails => $"Source #{SourceProgramId} → \"{NewName}\". Courses={CopyCourses}, Classes={CopyClassTemplates}, Schedules={CopyWeeklySchedules}, Assignments={CopyAssignments}, Materials={CopyMaterials}";
}
