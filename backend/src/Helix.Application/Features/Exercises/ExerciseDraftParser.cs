using System.Text.RegularExpressions;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Exercises.DTOs;

namespace Helix.Application.Features.Exercises;

/// <summary>Conservative suggestions only. Source pages remain available in full for mandatory review.</summary>
public static partial class ExerciseDraftParser
{
    [GeneratedRegex(@"^\s*(?:Question\s+|Câu\s+)?(\d{1,3})[.\):]\s+(.+)$", RegexOptions.IgnoreCase)]
    private static partial Regex QuestionStart();
    [GeneratedRegex(@"(?:^|\s+)([A-H])[.)]\s+")]
    private static partial Regex ChoiceStart();
    [GeneratedRegex(@"^\s*(?:ANSWER\s*KEY|ANSWERS|KEY|ĐÁP\s*ÁN)\s*[:\-]?\s*$", RegexOptions.IgnoreCase)]
    private static partial Regex AnswerHeading();
    [GeneratedRegex(@"(\d{1,3})\s*[.\):\-]\s*([A-H])(?:\b|$)", RegexOptions.IgnoreCase)]
    private static partial Regex KeyPair();

    public static ExerciseDraftDto Suggest(IReadOnlyList<ExtractedExercisePage> pages)
    {
        var questions = new List<ExerciseQuestionDto>();
        string? prompt = null;
        var sourcePage = 1;
        var options = new List<ExerciseOptionDto>();
        var answerSection = false;
        var sourceNumbers = new List<string>();
        var sourceNumber = "";
        var keys = new Dictionary<string, string>(StringComparer.Ordinal);
        var ambiguousKeys = new HashSet<string>(StringComparer.Ordinal);
        void Flush()
        {
            if (prompt is not null && options.Count >= 2 && questions.Count < ExerciseRules.MaxQuestions)
            {
                questions.Add(new($"q{questions.Count + 1}", "SingleChoice", prompt.Trim(), "", options.ToArray(), [], 1, sourcePage, false));
                sourceNumbers.Add(sourceNumber);
            }
            prompt = null;
            options.Clear();
        }
        foreach (var page in pages)
        {
            foreach (var rawLine in page.Text.Split('\n'))
            {
                var line = rawLine.Trim();
                if (AnswerHeading().IsMatch(line)) { Flush(); answerSection = true; }
                if (answerSection)
                {
                    var pairs = KeyPair().Matches(line);
                    // Only a complete key row, not a teacher explanation or mixed prose.
                    if (pairs.Count > 0 && KeyPair().Replace(line, "").All(c => char.IsWhiteSpace(c) || c is ',' or ';' or '|'))
                        foreach (Match pair in pairs)
                        {
                            var number = pair.Groups[1].Value;
                            var value = pair.Groups[2].Value.ToUpperInvariant();
                            if (keys.TryGetValue(number, out var previous) && previous != value) ambiguousKeys.Add(number);
                            keys[number] = value;
                        }
                    continue;
                }
                var question = QuestionStart().Match(line);
                if (question.Success)
                {
                    Flush();
                    prompt = question.Groups[2].Value;
                    sourcePage = page.Number;
                    sourceNumber = question.Groups[1].Value;
                    line = prompt;
                }
                if (prompt is null || line.Length == 0) continue;
                var choices = ChoiceStart().Matches(line);
                if (choices.Count > 0)
                {
                    if (question.Success) prompt = line[..choices[0].Index].Trim();
                    for (var i = 0; i < choices.Count; i++)
                    {
                        var match = choices[i];
                        var end = i + 1 < choices.Count ? choices[i + 1].Index : line.Length;
                        options.Add(new(match.Groups[1].Value, line[(match.Index + match.Length)..end].Trim()));
                    }
                }
                else if (!question.Success)
                {
                    if (options.Count == 0) prompt += "\n" + line;
                    else options[^1] = options[^1] with { Text = options[^1].Text + "\n" + line };
                }
            }
        }
        Flush();
        for (var index = 0; index < questions.Count; index++)
        {
            var number = sourceNumbers[index];
            if (sourceNumbers.Count(n => n == number) == 1 && !ambiguousKeys.Contains(number) &&
                keys.TryGetValue(number, out var key) && questions[index].Options.Any(o => o.Id == key))
                questions[index] = questions[index] with { AcceptedAnswers = [key] };
        }
        // Fallback only: avoid changing existing numbered-question/key semantics in mixed documents.
        if (questions.Count == 0)
            foreach (var candidate in pages.SelectMany(ExerciseLayoutParser.Suggest).Take(ExerciseRules.MaxQuestions))
                questions.Add(candidate with { Id = $"q{questions.Count + 1}" });
        return new(questions, [], "");
    }
}
