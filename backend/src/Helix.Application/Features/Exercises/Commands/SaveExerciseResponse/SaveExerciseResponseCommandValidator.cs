using FluentValidation;

namespace Helix.Application.Features.Exercises.Commands.SaveExerciseResponse;

public class SaveExerciseResponseCommandValidator : AbstractValidator<SaveExerciseResponseCommand>
{
    public SaveExerciseResponseCommandValidator()
    {
        RuleFor(x => x.AssignmentId).GreaterThan(0);
        RuleFor(x => x.Answers).NotNull().Must(a => a is not null && a.Count <= ExerciseRules.MaxQuestions &&
            a.All(v => v is not null && v.QuestionId is not null && v.QuestionId.Length <= 64 && v.Value is not null && v.Value.Length <= 20000));
    }
}
