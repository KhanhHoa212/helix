using Helix.Application.Common.Security;
using MediatR;

namespace Helix.Application.Features.Classes.Commands.ArchiveClass;

public record ArchiveClassCommand(long Id) : IRequest<bool>, IAuditableCommand
{
    public string AuditAction => "Class.Archived";
    public string AuditEntityType => "Class";
    public string AuditEntityId => Id.ToString();
}
