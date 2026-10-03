using System.Text.RegularExpressions;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Exercises.DTOs;

namespace Helix.Application.Features.Exercises;

/// <summary>Sentence-by-sentence verb-form worksheets without an answer key; grading stays manual.</summary>
public static partial class VerbFormWordParser
{
    [GeneratedRegex(@"^(?:Exercise\s+\d+\s*:\s*Put the verbs|Bài\s+\d+\.\s*Chia động từ|Chia động từ trong ngoặc|Hoàn thành các câu sau|Cho dạng đúng của động từ)", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex Heading();
    [GeneratedRegex(@"^\s*\d{1,3}[.)]\s*")]
    private static partial Regex Numbered();
    [GeneratedRegex(@"^(?:ANSWER\s*KEY|ANSWERS|KEY|ĐÁP\s*ÁN)\b", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex AnswerKey();

    public static bool IsWorksheet(IReadOnlyList<string> paragraphs) =>
        paragraphs.Any(p => Heading().IsMatch(p)) &&
        paragraphs.Any(p => p.Contains("____", StringComparison.Ordinal) || p.Contains('…'));

    public static IReadOnlyList<ExtractedExercisePage> Sections(IReadOnlyList<string> paragraphs)
    {
        var sections = new List<List<string>>();
        var preface = new List<string>();
        foreach (var paragraph in paragraphs)
        {
            if (Heading().IsMatch(paragraph))
            {
                if (sections.Count == 0)
                {
                    if (preface.Any(p => Numbered().IsMatch(p) || AnswerKey().IsMatch(p) ||
                        p.Contains("____", StringComparison.Ordinal) || p.Contains('…')))
                        throw new InvalidDataException("Unmapped questions or answers appear before the first exercise heading.");
                    sections.Add([.. preface]);
                }
                else sections.Add([]);
            }
            if (sections.Count == 0) preface.Add(paragraph);
            else sections[^1].Add(paragraph);
        }
        if (sections.Count is < 1 or > ExerciseRules.MaxPages)
            throw new InvalidDataException("Invalid verb-form worksheet sections.");
        return sections.Select((lines, index) => new ExtractedExercisePage(index + 1,
            string.Join("\n", lines), "docx-verb-form",
            ["No answer key was found. Students fill the blanks; the teacher grades these responses manually."], "")).ToList();
    }

    public static ExerciseDraftDto Suggest(IReadOnlyList<ExtractedExercisePage> sections)
    {
        var questions = new List<ExerciseQuestionDto>();
        foreach (var section in sections)
        {
            var lines = section.Text.Split('\n', StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries);
            var headingIndex = Array.FindIndex(lines, Heading().IsMatch);
            if (headingIndex < 0 || headingIndex == lines.Length - 1)
                throw new InvalidDataException("Verb-form section has no heading or questions.");
            var context = string.Join("\n", lines[..(headingIndex + 1)]);
            if (context.Length > 30000) throw new InvalidDataException("Verb-form instructions exceed editor limits.");
            var numbered = Numbered().IsMatch(lines[headingIndex + 1]);
            var items = new List<string>();
            foreach (var line in lines.Skip(headingIndex + 1))
            {
                if (AnswerKey().IsMatch(line))
                    throw new InvalidDataException("Answer keys in verb-form worksheets need separate review before import.");
                if (numbered && !Numbered().IsMatch(line))
                {
                    if (items.Count == 0) throw new InvalidDataException("Verb-form continuation has no question.");
                    items[^1] += "\n" + line;
                }
                else items.Add(line);
            }
            if (items.Count == 0) throw new InvalidDataException("Verb-form section has no questions.");
            foreach (var item in items)
            {
                if (item.Length > 10000) throw new InvalidDataException("Verb-form question exceeds editor limits.");
                questions.Add(new($"q{questions.Count + 1}", "FillBlank", item, context, [], [],
                    1, section.Number, false));
            }
        }
        if (questions.Count is < 1 or > ExerciseRules.MaxQuestions)
            throw new InvalidDataException("Verb-form worksheet exceeds the supported question count.");
        return new(questions, [], "");
    }
}
