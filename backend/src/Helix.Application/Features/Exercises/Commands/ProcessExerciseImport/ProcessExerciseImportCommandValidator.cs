using FluentValidation;

namespace Helix.Application.Features.Exercises.Commands.ProcessExerciseImport;

public class ProcessExerciseImportCommandValidator : AbstractValidator<ProcessExerciseImportCommand>
{
    public ProcessExerciseImportCommandValidator() => RuleFor(x => x.ExerciseId).GreaterThan(0);
}
