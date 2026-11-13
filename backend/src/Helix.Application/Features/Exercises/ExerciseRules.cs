using System.Text;
using Helix.Application.Common.Exceptions;
using Helix.Application.Features.Exercises.DTOs;

namespace Helix.Application.Features.Exercises;

/// <summary>Pure publication and evaluation rules; OCR never decides the approved answer key.</summary>
public static class ExerciseRules
{
    public static bool IsBoundedDraft(ExerciseDraftDto? draft) => draft is not null &&
        (draft.CoverageNotes?.Length ?? 0) <= 10000 && (draft.ReviewedPages?.Count ?? 0) <= MaxPages &&
        draft.Questions is not null && draft.Questions.Count <= MaxQuestions && draft.Questions.All(q => q is not null &&
            q.Id is not null && q.Id.Length <= 64 && q.Kind is not null && Kinds.Contains(q.Kind) &&
            q.Prompt is not null && q.Prompt.Length <= 10000 && q.Context is not null && q.Context.Length <= 30000 &&
            (q.Explanation is null || q.Explanation.Length <= 10000) && q.Points is >= 0 and <= 10000 &&
            (q.SourceAnswerEvidence is null || q.SourceAnswerEvidence.Length <= 5000) &&
            q.Options is not null && q.Options.Count <= 8 && q.Options.All(o => o is not null && o.Id is not null && o.Id.Length <= 64 && o.Text is not null && o.Text.Length <= 5000) &&
            q.AcceptedAnswers is not null && q.AcceptedAnswers.Count <= 20 && q.AcceptedAnswers.All(a => a is not null && a.Length <= 2000));

    public const int MaxQuestions = 200;
    public const int MaxPages = 60;
    public const long MaxPdfBytes = 50 * 1024 * 1024;
    public static readonly IReadOnlySet<string> Kinds =
        new HashSet<string>(["SingleChoice", "MultipleChoice", "TrueFalse", "ShortAnswer", "Essay", "FillBlank"], StringComparer.Ordinal);

    public static ExerciseDraftDto BalancePoints(ExerciseDraftDto draft, decimal maxScore)
    {
        if (draft.Questions.Count == 0 || draft.Questions.Sum(q => q.Points) == maxScore) return draft;
        var cents = decimal.Round(maxScore * 100, 0);
        if (cents != maxScore * 100 || cents < draft.Questions.Count)
            throw new ValidationException("Draft", "The assignment score is too small to give every question a positive score.");
        var each = decimal.Floor(cents / draft.Questions.Count);
        var remainder = (int)(cents % draft.Questions.Count);
        return draft with
        {
            Questions = draft.Questions.Select((question, index) =>
                question with { Points = (each + (index < remainder ? 1 : 0)) / 100 }).ToList()
        };
    }

    public static IReadOnlyList<string> PublicationErrors(ExerciseDraftDto draft, int pageCount, decimal maxScore)
    {
        var errors = new List<string>();
        if (pageCount is < 1 or > MaxPages) errors.Add("Invalid source page count.");
        if (draft.Questions.Count is < 1 or > MaxQuestions) errors.Add($"Provide 1–{MaxQuestions} questions.");
        if (draft.Questions.Select(q => q.Id).Distinct(StringComparer.Ordinal).Count() != draft.Questions.Count)
            errors.Add("Question IDs must be unique.");
        if (maxScore <= 0 || draft.Questions.Sum(q => q.Points) != maxScore)
            errors.Add("Question points must total the assignment maximum score.");

        foreach (var question in draft.Questions)
        {
            var prefix = $"Question {question.Id}: ";
            if (string.IsNullOrWhiteSpace(question.Id) || question.Id.Length > 64) errors.Add(prefix + "invalid ID.");
            if (!Kinds.Contains(question.Kind)) errors.Add(prefix + "unsupported question type.");
            if (string.IsNullOrWhiteSpace(question.Prompt) || question.Prompt.Length > 10000)
                errors.Add(prefix + "a prompt of at most 10000 characters is required.");
            if (question.Context.Length > 30000 || question.Explanation?.Length > 10000)
                errors.Add(prefix + "context or explanation is too long.");
            if (question.SourcePage < 1 || question.SourcePage > pageCount) errors.Add(prefix + "invalid source page.");
            if (question.Points <= 0 || question.Points > 10000 || decimal.Round(question.Points, 2) != question.Points)
                errors.Add(prefix + "points must be positive with at most two decimal places.");
            if (question.Image is { } image &&
                (image.Page < 1 || image.Page > pageCount || image.X < 0 || image.Y < 0 ||
                 image.Width <= 0 || image.Height <= 0 || image.X + image.Width > 1 || image.Y + image.Height > 1))
                errors.Add(prefix + "image region must be inside a source page (normalized coordinates).");
            if (question.AcceptedAnswers.Any(a => string.IsNullOrWhiteSpace(a) || a.Length > 2000) || question.AcceptedAnswers.Count > 20)
                errors.Add(prefix + "answer keys must be nonempty and bounded.");

            if (question.Kind is "SingleChoice" or "MultipleChoice" or "TrueFalse")
            {
                var minimum = 2;
                var maximum = question.Kind == "TrueFalse" ? 2 : 8;
                if (question.Options.Count < minimum || question.Options.Count > maximum ||
                    question.Options.Any(o => string.IsNullOrWhiteSpace(o.Id) || o.Id.Length > 64 || string.IsNullOrWhiteSpace(o.Text) || o.Text.Length > 5000) ||
                    question.Options.Select(o => o.Id).Distinct(StringComparer.Ordinal).Count() != question.Options.Count)
                    errors.Add(prefix + "provide unique, nonempty options (two for true/false).");

                if (question.Kind is "SingleChoice" or "TrueFalse")
                {
                    if (question.AcceptedAnswers.Count != 1 || !question.Options.Any(o => o.Id == question.AcceptedAnswers.FirstOrDefault()))
                        errors.Add(prefix + "select exactly one existing correct option.");
                }
                else if (question.Kind == "MultipleChoice")
                {
                    if (question.Options.Any(o => o.Id.Contains(',') || o.Id != o.Id.Trim()) ||
                        question.AcceptedAnswers.Count < 1 ||
                        question.AcceptedAnswers.Distinct(StringComparer.Ordinal).Count() != question.AcceptedAnswers.Count ||
                        !question.AcceptedAnswers.All(a => question.Options.Any(o => o.Id == a)))
                        errors.Add(prefix + "select distinct existing correct options with IDs containing no commas or surrounding whitespace.");
                }
            }
            else
            {
                if (question.Options.Count != 0) errors.Add(prefix + "text questions cannot have options.");
                if (question.Kind == "ShortAnswer" && question.AcceptedAnswers.Count == 0)
                    errors.Add(prefix + "provide at least one accepted answer.");
                if (question.Kind is "Essay" or "FillBlank" && question.AcceptedAnswers.Count != 0)
                    errors.Add(prefix + "manual-grade questions cannot have an automatic answer key.");
            }
        }
        return errors;
    }

    public static void ValidateAnswers(IReadOnlyList<ExerciseQuestionDto> questions, IReadOnlyList<ExerciseAnswerDto> answers)
    {
        if (answers.Count > MaxQuestions || answers.Select(a => a.QuestionId).Distinct(StringComparer.Ordinal).Count() != answers.Count)
            throw new ValidationException("Answers", "Duplicate or excessive answers.");
        var byId = questions.ToDictionary(q => q.Id, StringComparer.Ordinal);
        foreach (var answer in answers)
        {
            if (!byId.TryGetValue(answer.QuestionId, out var question))
                throw new ValidationException("Answers", "An answer refers to an unknown question.");
            if (answer.Value.Length > 20000)
                throw new ValidationException("Answers", "An answer is too long.");
            if (question.Kind is "SingleChoice" or "TrueFalse" && answer.Value.Length > 0 &&
                !question.Options.Any(o => o.Id == answer.Value))
                throw new ValidationException("Answers", "An answer refers to an unknown option.");
            if (question.Kind == "MultipleChoice" && answer.Value.Length > 0)
            {
                var selectedOptions = answer.Value.Split(',', StringSplitOptions.TrimEntries);
                if (selectedOptions.Length > question.Options.Count ||
                    selectedOptions.Distinct(StringComparer.Ordinal).Count() != selectedOptions.Length ||
                    selectedOptions.Any(sel => !question.Options.Any(o => o.Id == sel)))
                    throw new ValidationException("Answers", "Choose distinct existing options.");
            }
        }
    }

    public static ExerciseDetailedEvaluationDto EvaluateDetailed(
        IReadOnlyList<ExerciseQuestionDto> questions,
        IReadOnlyList<ExerciseAnswerDto> answers)
    {
        ValidateAnswers(questions, answers);
        var values = answers.ToDictionary(a => a.QuestionId, a => a.Value, StringComparer.Ordinal);
        decimal earned = 0;
        var evaluations = new List<ExerciseQuestionEvaluationDto>(questions.Count);

        foreach (var question in questions)
        {
            if (question.Kind is "Essay" or "FillBlank")
            {
                evaluations.Add(new ExerciseQuestionEvaluationDto(
                    question.Id,
                    IsCorrect: null,
                    EarnedPoints: 0m));
                continue;
            }

            if (!values.TryGetValue(question.Id, out var value) || string.IsNullOrWhiteSpace(value))
            {
                evaluations.Add(new ExerciseQuestionEvaluationDto(
                    question.Id,
                    IsCorrect: false,
                    EarnedPoints: 0m,
                    SelectedWrongOptionIds: null,
                    MissingCorrectOptionIds: question.AcceptedAnswers.ToList()));
                continue;
            }

            bool correct;
            IReadOnlyList<string>? wrongSelected = null;
            IReadOnlyList<string>? missingCorrect = null;

            if (question.Kind == "ShortAnswer")
            {
                correct = question.AcceptedAnswers.Any(a => Normalize(a) == Normalize(value));
                if (!correct)
                {
                    missingCorrect = question.AcceptedAnswers.ToList();
                }
            }
            else if (question.Kind == "MultipleChoice")
            {
                var selectedOptions = value.Split(',', StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries)
                    .ToHashSet(StringComparer.Ordinal);
                var acceptedSet = question.AcceptedAnswers.ToHashSet(StringComparer.Ordinal);
                correct = selectedOptions.SetEquals(acceptedSet);
                if (!correct)
                {
                    wrongSelected = selectedOptions.Except(acceptedSet).ToList();
                    missingCorrect = acceptedSet.Except(selectedOptions).ToList();
                }
            }
            else
            {
                // SingleChoice, TrueFalse
                correct = question.AcceptedAnswers.Contains(value, StringComparer.Ordinal);
                if (!correct)
                {
                    wrongSelected = [value];
                    missingCorrect = question.AcceptedAnswers.ToList();
                }
            }

            var questionEarned = correct ? question.Points : 0m;
            earned += questionEarned;

            evaluations.Add(new ExerciseQuestionEvaluationDto(
                question.Id,
                IsCorrect: correct,
                EarnedPoints: questionEarned,
                SelectedWrongOptionIds: wrongSelected,
                MissingCorrectOptionIds: missingCorrect));
        }

        return new ExerciseDetailedEvaluationDto(
            earned,
            questions.Sum(q => q.Points),
            questions.Any(q => q.Kind is "Essay" or "FillBlank"),
            evaluations);
    }

    public static ExerciseEvaluationDto Evaluate(IReadOnlyList<ExerciseQuestionDto> questions, IReadOnlyList<ExerciseAnswerDto> answers)
    {
        var detailed = EvaluateDetailed(questions, answers);
        return new ExerciseEvaluationDto(detailed.EarnedPoints, detailed.PossiblePoints, detailed.RequiresManualGrading);
    }

    public static StudentExerciseQuestionDto ForStudent(ExerciseQuestionDto question) => ForStudent(question, false);

    public static StudentExerciseQuestionDto ForStudent(ExerciseQuestionDto question, bool revealAnswers) => new(
        question.Id, question.Kind, question.Prompt, question.Context, question.Options, question.Points, question.Image is not null,
        revealAnswers ? question.AcceptedAnswers : null,
        null); // F-20: Never leak unreviewed DraftJson.Explanation. Approved pedagogical explanations are served exclusively via GetSubmissionExerciseReviewQuery for incorrect answers.

    private static string Normalize(string value) => value.Trim().Normalize(NormalizationForm.FormC);
}
