using FluentValidation;

namespace Helix.Application.Features.ExerciseTemplates.Commands.DeleteExerciseTemplate;

public class DeleteExerciseTemplateCommandValidator : AbstractValidator<DeleteExerciseTemplateCommand>
{
    public DeleteExerciseTemplateCommandValidator()
    {
        RuleFor(x => x.Id).GreaterThan(0);
        RuleFor(x => x.ExpectedUpdatedAt).NotEqual(default(DateTimeOffset));
    }
}
