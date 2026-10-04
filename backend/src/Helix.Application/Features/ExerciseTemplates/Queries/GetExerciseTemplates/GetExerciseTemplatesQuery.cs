using Helix.Application.Common.Responses;
using Helix.Application.Features.ExerciseTemplates.DTOs;
using MediatR;

namespace Helix.Application.Features.ExerciseTemplates.Queries.GetExerciseTemplates;

public record GetExerciseTemplatesQuery(
    int PageNumber = 1,
    int PageSize = 20,
    string? Search = null,
    int? SkillAreaId = null) : IRequest<PagedResponse<ExerciseTemplateDto>>;
