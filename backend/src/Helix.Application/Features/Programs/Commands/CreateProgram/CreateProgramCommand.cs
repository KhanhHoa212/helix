using Helix.Application.Common.Security;
using Helix.Application.Features.Programs.DTOs;
using MediatR;

namespace Helix.Application.Features.Programs.Commands.CreateProgram;

public record CreateProgramCommand(
    string Name,
    string? Description,
    DateOnly? StartDate,
    DateOnly? EndDate,
    string? HopeSchoolLink
) : IRequest<ProgramDto>, IAuditableCommand
{
    public string AuditAction => "Program.Created";
    public string AuditEntityType => "Program";
    public string? AuditEntityId => null;
    public string AuditDetails => $"Name: {Name}";
}
