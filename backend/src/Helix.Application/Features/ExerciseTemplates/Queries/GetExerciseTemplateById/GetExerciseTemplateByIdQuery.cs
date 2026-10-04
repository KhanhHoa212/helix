using Helix.Application.Features.ExerciseTemplates.DTOs;
using MediatR;

namespace Helix.Application.Features.ExerciseTemplates.Queries.GetExerciseTemplateById;

public record GetExerciseTemplateByIdQuery(long Id) : IRequest<ExerciseTemplateDetailDto>;
