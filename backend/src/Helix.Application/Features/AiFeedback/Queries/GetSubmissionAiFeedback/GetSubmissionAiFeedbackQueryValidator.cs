using FluentValidation;

namespace Helix.Application.Features.AiFeedback.Queries.GetSubmissionAiFeedback;

public class GetSubmissionAiFeedbackQueryValidator : AbstractValidator<GetSubmissionAiFeedbackQuery>
{
    public GetSubmissionAiFeedbackQueryValidator()
    {
        RuleFor(x => x.SubmissionId)
            .GreaterThan(0)
            .WithMessage("SubmissionId must be greater than zero.");
    }
}

