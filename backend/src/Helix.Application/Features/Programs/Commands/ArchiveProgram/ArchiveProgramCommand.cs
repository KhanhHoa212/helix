using Helix.Application.Common.Security;
using MediatR;

namespace Helix.Application.Features.Programs.Commands.ArchiveProgram;

public record ArchiveProgramCommand(long Id) : IRequest<bool>, IAuditableCommand
{
    public string AuditAction => "Program.Archived";
    public string AuditEntityType => "Program";
    public string AuditEntityId => Id.ToString();
}
