using Helix.Application.Common.Security;
using MediatR;

namespace Helix.Application.Features.Programs.Commands.RestoreProgram;

public record RestoreProgramCommand(long Id) : IRequest<bool>, IAuditableCommand
{
    public string AuditAction => "Program.Restored";
    public string AuditEntityType => "Program";
    public string AuditEntityId => Id.ToString();
}
