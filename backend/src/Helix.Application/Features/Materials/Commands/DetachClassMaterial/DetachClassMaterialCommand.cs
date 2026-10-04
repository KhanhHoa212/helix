using MediatR;

namespace Helix.Application.Features.Materials.Commands.DetachClassMaterial;

public record DetachClassMaterialCommand(long ClassId, long MaterialId) : IRequest;
