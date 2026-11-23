using FluentValidation;

namespace Helix.Application.Features.AiFeedback.Commands.ApproveSubmissionAiFeedback;

public class ApproveSubmissionAiFeedbackCommandValidator : AbstractValidator<ApproveSubmissionAiFeedbackCommand>
{
    public const int MaxOverallLength = 4000;
    public const int MaxSummaryLength = 2000;
    public const int MaxQuestions = 50;
    public const int MaxListItems = 15;
    public const int MaxListItemLength = 500;

    public ApproveSubmissionAiFeedbackCommandValidator()
    {
        RuleFor(x => x.SubmissionId).GreaterThan(0);
        RuleFor(x => x.ExpectedUpdatedAt).NotEmpty();

        RuleFor(x => x.OverallFeedback)
            .MaximumLength(MaxOverallLength);

        RuleFor(x => x.Questions)
            .NotNull()
            .Must(q => q.Count <= MaxQuestions)
            .WithMessage($"At most {MaxQuestions} questions can be released.")
            .Must(q => q.Select(item => item.QuestionId).Distinct(StringComparer.Ordinal).Count() == q.Count)
            .WithMessage("Each question can be released only once.");

        RuleFor(x => x)
            .Must(x => !string.IsNullOrWhiteSpace(x.OverallFeedback) || x.Questions is { Count: > 0 })
            .WithName("Questions")
            .WithMessage("Released feedback cannot be empty.");

        RuleForEach(x => x.Questions).ChildRules(item =>
        {
            item.RuleFor(q => q.QuestionId).NotEmpty().MaximumLength(100);
            item.RuleFor(q => q.EvaluationSummary).NotEmpty().MaximumLength(MaxSummaryLength);
            item.RuleFor(q => q.ContentAnalysis).MaximumLength(MaxSummaryLength);
            item.RuleFor(q => q.Strengths).Must(BeBoundedList).WithMessage(ListMessage);
            item.RuleFor(q => q.Improvements).Must(BeBoundedList).WithMessage(ListMessage);
            item.RuleFor(q => q.GrammarIssues).Must(BeBoundedList).WithMessage(ListMessage);
            item.RuleFor(q => q.VocabularyNotes).Must(BeBoundedList).WithMessage(ListMessage);
        });
    }

    private const string ListMessage =
        "Each list may contain at most 15 items of at most 500 characters.";

    private static bool BeBoundedList(IReadOnlyList<string>? items) =>
        items is null || (items.Count <= MaxListItems && items.All(i => i is not null && i.Length <= MaxListItemLength));
}
