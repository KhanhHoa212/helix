using FluentValidation;

namespace Helix.Application.Features.Assessments.Commands.PublishAssessment;

public class PublishAssessmentCommandValidator : AbstractValidator<PublishAssessmentCommand>
{
    public PublishAssessmentCommandValidator()
    {
        RuleFor(x => x.AssessmentId).GreaterThan(0);
        RuleFor(x => x.ExpectedUpdatedAt).NotEqual(default(DateTimeOffset));
    }
}
