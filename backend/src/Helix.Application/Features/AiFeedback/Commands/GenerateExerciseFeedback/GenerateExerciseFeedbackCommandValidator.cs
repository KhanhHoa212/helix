using FluentValidation;

namespace Helix.Application.Features.AiFeedback.Commands.GenerateExerciseFeedback;

public class GenerateExerciseFeedbackCommandValidator : AbstractValidator<GenerateExerciseFeedbackCommand>
{
    public GenerateExerciseFeedbackCommandValidator()
    {
        RuleFor(x => x.AssignmentId)
            .GreaterThan(0)
            .WithMessage("AssignmentId must be greater than 0.");

        When(x => x.QuestionIds != null, () =>
        {
            RuleFor(x => x.QuestionIds!)
                .NotEmpty()
                .WithMessage("QuestionIds cannot be an empty list. Omit the field or pass null to generate for all questions.")
                .Must(ids => ids.Count <= ExerciseFeedbackPolicy.MaxBatchSize)
                .WithMessage($"Cannot request feedback generation for more than {ExerciseFeedbackPolicy.MaxBatchSize} questions at once.")
                .Must(ids => ids.Distinct(StringComparer.Ordinal).Count() == ids.Count)
                .WithMessage("QuestionIds contains duplicate entries.");
        });
    }
}
