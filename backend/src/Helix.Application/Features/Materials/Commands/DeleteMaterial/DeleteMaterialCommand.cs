using Helix.Application.Common.Security;
using MediatR;

namespace Helix.Application.Features.Materials.Commands.DeleteMaterial;

public record DeleteMaterialCommand(long MaterialId) : IRequest, IAuditableCommand
{
    public string AuditAction => "Material.Deleted";
    public string AuditEntityType => "Material";
    public string AuditEntityId => MaterialId.ToString();
}
