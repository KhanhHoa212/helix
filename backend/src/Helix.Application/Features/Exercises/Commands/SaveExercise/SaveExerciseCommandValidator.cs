using FluentValidation;
using Helix.Application.Features.Exercises.DTOs;

namespace Helix.Application.Features.Exercises.Commands.SaveExercise;

public class SaveExerciseCommandValidator : AbstractValidator<SaveExerciseCommand>
{
    public SaveExerciseCommandValidator()
    {
        RuleFor(x => x.AssignmentId).GreaterThan(0);
        RuleFor(x => x.ExpectedUpdatedAt).NotEmpty();
        RuleFor(x => x.Draft).NotNull().Must(IsBoundedDraft).WithMessage("Invalid or oversized exercise draft.");
    }

    private static bool IsBoundedDraft(ExerciseDraftDto? draft) => draft is not null && draft.CoverageNotes is not null &&
        draft.CoverageNotes.Length <= 10000 && draft.ReviewedPages is not null && draft.ReviewedPages.Count <= ExerciseRules.MaxPages &&
        draft.Questions is not null && draft.Questions.Count <= ExerciseRules.MaxQuestions && draft.Questions.All(q => q is not null &&
            q.Id is not null && q.Id.Length <= 64 && q.Kind is not null && ExerciseRules.Kinds.Contains(q.Kind) &&
            q.Prompt is not null && q.Prompt.Length <= 10000 && q.Context is not null && q.Context.Length <= 30000 &&
            (q.Explanation is null || q.Explanation.Length <= 10000) && q.Points is >= 0 and <= 10000 &&
            (q.SourceAnswerEvidence is null || q.SourceAnswerEvidence.Length <= 5000) &&
            q.Options is not null && q.Options.Count <= 8 && q.Options.All(o => o is not null && o.Id is not null && o.Id.Length <= 64 && o.Text is not null && o.Text.Length <= 5000) &&
            q.AcceptedAnswers is not null && q.AcceptedAnswers.Count <= 20 && q.AcceptedAnswers.All(a => a is not null && a.Length <= 2000));
}
