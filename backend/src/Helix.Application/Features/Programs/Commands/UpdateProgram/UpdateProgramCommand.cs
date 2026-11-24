using Helix.Application.Common.Security;
using Helix.Application.Features.Programs.DTOs;
using Helix.Domain.Enums;
using MediatR;

namespace Helix.Application.Features.Programs.Commands.UpdateProgram;

public record UpdateProgramCommand(
    long Id,
    string Name,
    string? Description,
    ProgramStatus Status,
    DateOnly? StartDate,
    DateOnly? EndDate,
    string? HopeSchoolLink,
    long? CoordinatorId = null
) : IRequest<ProgramDto>, IAuditableCommand
{
    public string AuditAction => "Program.Updated";
    public string AuditEntityType => "Program";
    public string AuditEntityId => Id.ToString();
    public string AuditDetails => $"Name: {Name}\nStatus: {Status}";
}
