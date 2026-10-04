using FluentValidation;

namespace Helix.Application.Features.Assessments.Commands.UpdateAssessment;

public class UpdateAssessmentCommandValidator : AbstractValidator<UpdateAssessmentCommand>
{
    public UpdateAssessmentCommandValidator()
    {
        RuleFor(x => x.AssessmentId).GreaterThan(0);
        RuleFor(x => x.Title).NotEmpty().MaximumLength(255);
        RuleFor(x => x.TimeLimitMinutes).GreaterThan(0).LessThanOrEqualTo(480);
        RuleFor(x => x).Must(x => x.IntermediateThreshold > x.ElementaryThreshold)
            .WithMessage("Intermediate threshold must be greater than elementary threshold.");
        RuleFor(x => x.BranchThreshold).InclusiveBetween(0, 100);
    }
}
