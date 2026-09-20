using FluentValidation;
using Helix.Domain.Enums;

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
        RuleFor(x => x.Options)
            .Must((command, options) => command.Type != QuestionType.SingleChoice
                || options.Count(i => i.IsCorrect) == 1)
            .WithMessage("Single-choice questions must have exactly one correct option.");
        RuleForEach(x => x.Options).ChildRules(o =>
        {
            o.RuleFor(i => i.Content).NotEmpty().MaximumLength(1000);
        });
        RuleFor(x => x.Stage).InclusiveBetween((short)1, (short)3);
        RuleFor(x => x.AudioStorageKey).MaximumLength(500);
        RuleFor(x => x.AudioTranscript).MaximumLength(4000);
        RuleFor(x => x.AllowedPlays).GreaterThanOrEqualTo(0).LessThanOrEqualTo(10);
    }
}
