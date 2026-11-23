using FluentValidation;

namespace Helix.Application.Features.Submissions.Queries.GetSubmissionExerciseReview;

public class GetSubmissionExerciseReviewQueryValidator : AbstractValidator<GetSubmissionExerciseReviewQuery>
{
    public GetSubmissionExerciseReviewQueryValidator()
    {
        RuleFor(x => x.SubmissionId)
            .GreaterThan(0)
            .WithMessage("SubmissionId must be greater than zero.");
    }
}

