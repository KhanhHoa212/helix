using FluentValidation;

namespace Helix.Application.Features.Assessments.Commands.DeleteAssessment;

public class DeleteAssessmentCommandValidator : AbstractValidator<DeleteAssessmentCommand>
{
    public DeleteAssessmentCommandValidator()
    {
        RuleFor(x => x.AssessmentId).GreaterThan(0);
    }
}
