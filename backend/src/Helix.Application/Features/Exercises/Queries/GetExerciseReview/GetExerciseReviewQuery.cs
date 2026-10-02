using Helix.Application.Features.Exercises.DTOs;
using MediatR;

namespace Helix.Application.Features.Exercises.Queries.GetExerciseReview;

public record GetExerciseReviewQuery(long AssignmentId) : IRequest<ExerciseReviewDto>;
