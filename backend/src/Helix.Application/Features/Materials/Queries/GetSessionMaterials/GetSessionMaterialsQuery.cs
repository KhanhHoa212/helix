using Helix.Application.Features.Materials.DTOs;
using MediatR;

namespace Helix.Application.Features.Materials.Queries.GetSessionMaterials;

public record GetSessionMaterialsQuery(long SessionId) : IRequest<IReadOnlyCollection<SessionMaterialDto>>;
