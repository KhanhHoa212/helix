using Helix.Application.Common.Security;
using Helix.Application.Features.Courses.DTOs;
using MediatR;

namespace Helix.Application.Features.Courses.Commands.DuplicateCourse;

public record DuplicateCourseCommand(
    long SourceCourseId,
    long TargetProgramId,
    string NewName,
    bool CopyClassTemplates,
    bool CopyWeeklySchedules,
    bool CopyAssignments,
    bool CopyMaterials
) : IRequest<DuplicateCourseResult>, IAuditableCommand
{
    public string AuditAction => "Course.Duplicated";
    public string AuditEntityType => "Course";
    public string AuditEntityId => SourceCourseId.ToString();
    public string AuditDetails => $"Source #{SourceCourseId} → program #{TargetProgramId} \"{NewName}\". Classes={CopyClassTemplates}, Schedules={CopyWeeklySchedules}, Assignments={CopyAssignments}, Materials={CopyMaterials}";
}
