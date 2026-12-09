using Helix.Application.Features.Materials.DTOs;
using MediatR;

namespace Helix.Application.Features.Materials.Queries.GetClassSessionMaterials;

public record GetClassSessionMaterialsQuery(long ClassId) : IRequest<IReadOnlyCollection<ClassSessionMaterialDto>>;
