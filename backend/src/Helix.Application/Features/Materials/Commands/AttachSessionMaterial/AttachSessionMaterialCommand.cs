using Helix.Application.Features.Materials.DTOs;
using MediatR;

namespace Helix.Application.Features.Materials.Commands.AttachSessionMaterial;

public record AttachSessionMaterialCommand(long SessionId, long MaterialId, short DisplayOrder) : IRequest<SessionMaterialDto>;
