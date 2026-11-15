using Helix.Application.Features.Submissions.DTOs;
using MediatR;

namespace Helix.Application.Features.Submissions.Queries.GetSubmissionExerciseReview;

/// <summary>
/// Query to retrieve deterministic question-level exercise evaluation with approved mentor explanations.
/// </summary>
public record GetSubmissionExerciseReviewQuery(long SubmissionId) : IRequest<SubmissionExerciseReviewDto>;

