using FluentValidation;

namespace Helix.Application.Features.Exercises.Queries.GetExerciseReview;

public class GetExerciseReviewQueryValidator : AbstractValidator<GetExerciseReviewQuery>
{
    public GetExerciseReviewQueryValidator() => RuleFor(x => x.AssignmentId).GreaterThan(0);
}
