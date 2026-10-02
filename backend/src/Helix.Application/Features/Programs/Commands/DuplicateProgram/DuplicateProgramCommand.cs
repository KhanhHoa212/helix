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
) : IRequest<DuplicateProgramResult>;
