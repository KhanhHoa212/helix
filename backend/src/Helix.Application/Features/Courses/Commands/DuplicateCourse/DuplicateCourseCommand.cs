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
) : IRequest<DuplicateCourseResult>;
