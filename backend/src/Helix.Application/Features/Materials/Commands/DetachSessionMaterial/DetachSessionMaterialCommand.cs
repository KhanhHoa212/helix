using MediatR;

namespace Helix.Application.Features.Materials.Commands.DetachSessionMaterial;

public record DetachSessionMaterialCommand(long SessionId, long MaterialId) : IRequest;
