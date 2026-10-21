using FluentValidation;

namespace Helix.Application.Features.Exercises.Commands.SaveExercise;

public class SaveExerciseCommandValidator : AbstractValidator<SaveExerciseCommand>
{
    public SaveExerciseCommandValidator()
    {
        RuleFor(x => x.AssignmentId).GreaterThan(0);
        RuleFor(x => x.ExpectedUpdatedAt).NotEmpty();
        RuleFor(x => x.Draft).NotNull().Must(ExerciseRules.IsBoundedDraft).WithMessage("Invalid or oversized exercise draft.");
    }

}
