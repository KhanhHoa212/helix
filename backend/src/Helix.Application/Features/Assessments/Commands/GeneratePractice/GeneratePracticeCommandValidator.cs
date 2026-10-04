using FluentValidation;

namespace Helix.Application.Features.Assessments.Commands.GeneratePractice;

public class GeneratePracticeCommandValidator : AbstractValidator<GeneratePracticeCommand>
{
    public GeneratePracticeCommandValidator()
    {
        RuleFor(x => x.SkillAreaIds).NotEmpty();
        RuleFor(x => x.QuestionCount).InclusiveBetween(1, 50);
        RuleFor(x => x.TimeLimitMinutes).InclusiveBetween(5, 480);
    }
}
