using FluentValidation;

namespace Helix.Application.Features.ExerciseTemplates.Commands.UpdateExerciseTemplate;

public class UpdateExerciseTemplateCommandValidator : AbstractValidator<UpdateExerciseTemplateCommand>
{
    public UpdateExerciseTemplateCommandValidator()
    {
        RuleFor(x => x.Id).GreaterThan(0);
        RuleFor(x => x.Title).NotEmpty().MaximumLength(255);
        RuleFor(x => x.SkillAreaId).GreaterThan(0);
        RuleFor(x => x.DraftJson).NotEmpty();
        RuleFor(x => x.ExpectedUpdatedAt).NotEqual(default(DateTimeOffset));
    }
}
