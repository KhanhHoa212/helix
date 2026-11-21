using Helix.Application.Common.Security;
using MediatR;

namespace Helix.Application.Features.Classes.Commands.DeleteClass;

public record DeleteClassCommand(long Id) : IRequest<bool>, IAuditableCommand
{
    public string AuditAction => "Class.Deleted";
    public string AuditEntityType => "Class";
    public string AuditEntityId => Id.ToString();
}
