using FluentValidation;

namespace Helix.Application.Features.ExerciseTemplates.Commands.CreateExerciseTemplate;

public class CreateExerciseTemplateCommandValidator : AbstractValidator<CreateExerciseTemplateCommand>
{
    public CreateExerciseTemplateCommandValidator()
    {
        RuleFor(x => x.Title).NotEmpty().MaximumLength(255);
        RuleFor(x => x.SkillAreaId).GreaterThan(0);
    }
}
