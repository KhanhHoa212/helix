using FluentValidation;
using Helix.Domain.Enums;

namespace Helix.Application.Features.Assessments.Commands.CreateAssessment;

public class CreateAssessmentCommandValidator : AbstractValidator<CreateAssessmentCommand>
{
    public CreateAssessmentCommandValidator()
    {
        RuleFor(x => x.Title).NotEmpty().MaximumLength(255);
        RuleFor(x => x.BankId).GreaterThan(0);
        RuleFor(x => x.TimeLimitMinutes).GreaterThan(0).LessThanOrEqualTo(480);
        RuleFor(x => x.MaxAttempts).GreaterThanOrEqualTo(1).LessThanOrEqualTo(100);
        RuleFor(x => x.ElementaryThreshold).InclusiveBetween(0, 100);
        RuleFor(x => x.IntermediateThreshold).InclusiveBetween(0, 100);
        RuleFor(x => x).Must(x => x.IntermediateThreshold > x.ElementaryThreshold)
            .WithMessage("Intermediate threshold must be greater than elementary threshold.");
        RuleFor(x => x.ClassId).GreaterThan(0).When(x => x.Purpose == AssessmentPurpose.ClassTest)
            .WithMessage("Class test requires a class.");
        RuleFor(x => x.MaxAttempts).Equal(1).When(x => x.Purpose == AssessmentPurpose.Placement)
            .WithMessage("Placement allows exactly one attempt.");
        RuleFor(x => x.IsStaged).Equal(false).When(x => x.Purpose == AssessmentPurpose.Placement)
            .WithMessage("Placement assessments use a fixed question set and cannot be staged.");
        RuleFor(x => x.BranchThreshold).InclusiveBetween(0, 100);
        RuleFor(x => x.QuestionCount).GreaterThan(0).LessThanOrEqualTo(500).When(x => x.QuestionCount.HasValue);
    }
}
