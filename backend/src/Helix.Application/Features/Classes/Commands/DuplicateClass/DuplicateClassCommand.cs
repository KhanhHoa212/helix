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
) : IRequest<DuplicateClassResult>;
