using Helix.Application.Features.Programs.DTOs;
using MediatR;

namespace Helix.Application.Features.Programs.Commands.CreateProgram;

public record CreateProgramCommand(
    string Name,
    string? Description,
    DateOnly? StartDate,
    DateOnly? EndDate,
    string? HopeSchoolLink
) : IRequest<ProgramDto>;
