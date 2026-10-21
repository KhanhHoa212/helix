using MediatR;

namespace Helix.Application.Features.Materials.Queries.GetMaterialAccessUrl;

public record GetMaterialAccessUrlQuery(long MaterialId, bool Download = false) : IRequest<string>;
