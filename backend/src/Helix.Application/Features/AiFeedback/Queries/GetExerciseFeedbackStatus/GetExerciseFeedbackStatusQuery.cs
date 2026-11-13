using Helix.Application.Features.AiFeedback.DTOs;
using MediatR;

namespace Helix.Application.Features.AiFeedback.Queries.GetExerciseFeedbackStatus;

public record GetExerciseFeedbackStatusQuery(long AssignmentId) : IRequest<ExerciseFeedbackSummaryDto>;

