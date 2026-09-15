using FluentValidation;

namespace Helix.Application.Features.Assessments.Commands.AddQuestion;

public class AddQuestionCommandValidator : AbstractValidator<AddQuestionCommand>
{
    public AddQuestionCommandValidator()
    {
        RuleFor(x => x.AssessmentId).GreaterThan(0);
        RuleFor(x => x.SkillAreaId).GreaterThan(0);
        RuleFor(x => x.Content).NotEmpty().MaximumLength(4000);
        RuleFor(x => x.Points).GreaterThan(0).LessThanOrEqualTo(100);
        RuleFor(x => x.Options).NotNull().Must(o => o.Count >= 2)
            .WithMessage("A question requires at least 2 options.");
        RuleFor(x => x.Options).Must(o => o.Any(i => i.IsCorrect))
            .WithMessage("At least one option must be correct.");
        RuleForEach(x => x.Options).ChildRules(o =>
        {
            o.RuleFor(i => i.Content).NotEmpty().MaximumLength(1000);
        });
    }
}
