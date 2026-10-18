using Helix.Application.Common.Responses;
using Helix.Application.Features.Materials.DTOs;
using MediatR;

namespace Helix.Application.Features.Materials.Queries.GetMaterials;

public record GetMaterialsQuery(long ClassId, int PageNumber = 1, int PageSize = 20,
    string? Search = null, int? SkillAreaId = null, bool UnassignedOnly = false)
    : IRequest<PagedResponse<MaterialDto>>;
