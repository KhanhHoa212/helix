using FluentValidation;

namespace Helix.Application.Features.Exercises.Commands.SaveExercise;

public class SaveExerciseCommandValidator : AbstractValidator<SaveExerciseCommand>
{
    public SaveExerciseCommandValidator()
    {
        RuleFor(x => x.AssignmentId).GreaterThan(0);
        RuleFor(x => x.ExpectedUpdatedAt).NotEmpty();
        RuleFor(x => x.Draft).NotNull().Must(ExerciseRules.IsBoundedDraft).WithMessage("Invalid or oversized exercise draft.");
        RuleFor(x => x.Draft.AiFeedbackLanguage)
            .Must(l => l is null || AiFeedback.AiFeedbackLanguages.IsSupported(l))
            .WithMessage("Ngôn ngữ phản hồi AI không hợp lệ (chỉ hỗ trợ vi hoặc en).")
            .When(x => x.Draft is not null);
    }

}
