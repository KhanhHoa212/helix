using MediatR;

namespace Helix.Application.Features.Materials.Commands.DeleteMaterial;

public record DeleteMaterialCommand(long MaterialId) : IRequest;
