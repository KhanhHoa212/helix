using Helix.Application.Common.Security;
using MediatR;

namespace Helix.Application.Features.Programs.Commands.DeleteProgram;

public record DeleteProgramCommand(long Id) : IRequest<bool>, IAuditableCommand
{
    public string AuditAction => "Program.Deleted";
    public string AuditEntityType => "Program";
    public string AuditEntityId => Id.ToString();
}
