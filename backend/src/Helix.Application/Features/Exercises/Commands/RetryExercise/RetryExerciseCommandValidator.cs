using FluentValidation;

namespace Helix.Application.Features.Exercises.Commands.RetryExercise;

public class RetryExerciseCommandValidator : AbstractValidator<RetryExerciseCommand>
{
    public RetryExerciseCommandValidator()
    {
        RuleFor(x => x.AssignmentId).GreaterThan(0);
        RuleFor(x => x.ExpectedUpdatedAt).NotEmpty();
    }
}
