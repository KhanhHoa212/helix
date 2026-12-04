using Helix.Application.Features.AiPractice.DTOs;

namespace Helix.Application.Features.AiPractice.Common;

/// <summary>
/// Checks the shape of practice questions a model wrote, and returns them in the form the screens read. Even with a response schema a model
/// can leave a field empty, repeat an option or name an answer that is not there, and a student must never be shown a question they cannot
/// answer. It checks shape only: it cannot tell whether the marked answer is right.
/// </summary>
public static class PracticeQuestionValidator
{
    public const int QuestionCount = 5;
    public const string SingleChoice = "SingleChoice";
    private static readonly string[] OptionIds = ["A", "B", "C", "D"];

    /// <param name="mistakeIds">The mistake ids that were sent. Null when none were, so that no question may name one.</param>
    /// <returns>The cleaned questions, or null with the first problem found in <paramref name="problem"/>.</returns>
    public static IReadOnlyList<AiWorkoutQuestionDto>? Validate(
        IReadOnlyList<AiWorkoutQuestionDto>? questions, IReadOnlyCollection<string>? mistakeIds, out string? problem)
    {
        var (cleaned, found) = Check(questions, mistakeIds);
        problem = found;
        return cleaned;
    }

    private static (IReadOnlyList<AiWorkoutQuestionDto>? Questions, string? Problem) Check(
        IReadOnlyList<AiWorkoutQuestionDto>? questions, IReadOnlyCollection<string>? mistakeIds)
    {
        if (questions is null || questions.Count != QuestionCount)
            return (null, $"expected {QuestionCount} questions, got {questions?.Count ?? 0}");

        var cleaned = new List<AiWorkoutQuestionDto>(QuestionCount);
        var ids = new HashSet<string>(StringComparer.Ordinal);
        for (var index = 0; index < questions.Count; index++)
        {
            var q = questions[index];
            (IReadOnlyList<AiWorkoutQuestionDto>?, string?) Fail(string text) => (null, $"question {index + 1}: {text}");

            if (q is null) { return Fail("missing"); }
            var id = q.Id?.Trim();
            if (string.IsNullOrEmpty(id) || !ids.Add(id)) { return Fail("the id is empty or repeated"); }
            if (string.IsNullOrWhiteSpace(q.Prompt)) { return Fail("no prompt"); }
            if (string.IsNullOrWhiteSpace(q.Explanation)) { return Fail("no explanation"); }
            if (string.IsNullOrWhiteSpace(q.SkillAreaName)) { return Fail("no skill"); }

            if (q.Options is null || q.Options.Count != OptionIds.Length) { return Fail("it needs exactly four options"); }
            var options = new List<AiQuestionOptionDto>(OptionIds.Length);
            foreach (var option in q.Options)
            {
                if (option is null || string.IsNullOrWhiteSpace(option.Content)) { return Fail("an option has no text"); }
                options.Add(new AiQuestionOptionDto((option.Id ?? "").Trim().ToUpperInvariant(), option.Content.Trim()));
            }
            if (!options.Select(o => o.Id).OrderBy(x => x, StringComparer.Ordinal).SequenceEqual(OptionIds)) { return Fail("the option ids must be A, B, C and D"); }
            if (options.Select(o => o.Content).Distinct(StringComparer.OrdinalIgnoreCase).Count() != OptionIds.Length) { return Fail("two options say the same thing"); }

            if (q.AcceptedAnswers is null || q.AcceptedAnswers.Count != 1) { return Fail("it needs exactly one correct answer"); }
            var answer = (q.AcceptedAnswers[0] ?? "").Trim().ToUpperInvariant();
            if (!OptionIds.Contains(answer)) { return Fail("the correct answer is not one of the options"); }

            // The mistake prompt asks for "null" on a general question, and a text-typed field can only say so in words.
            var mistakeId = string.IsNullOrWhiteSpace(q.MistakeId) || q.MistakeId.Trim().Equals("null", StringComparison.OrdinalIgnoreCase)
                ? null : q.MistakeId.Trim();
            if (mistakeId is not null && (mistakeIds is null || !mistakeIds.Contains(mistakeId, StringComparer.OrdinalIgnoreCase)))
            {
                // A mistake the student never made is made up.
                return Fail("it names a mistake that was not sent");
            }

            cleaned.Add(new AiWorkoutQuestionDto(
                id,
                q.SkillAreaName.Trim(),
                SingleChoice,
                q.Prompt.Trim(),
                options.OrderBy(o => o.Id, StringComparer.Ordinal).ToList(),
                [answer],
                q.Explanation.Trim(),
                mistakeId is null ? null : mistakeIds!.First(m => string.Equals(m, mistakeId, StringComparison.OrdinalIgnoreCase)),
                string.IsNullOrWhiteSpace(q.GrammarRuleTag) ? null : q.GrammarRuleTag.Trim(),
                q.SourceSessionCreatedAt));
        }

        return (cleaned, null);
    }
}
