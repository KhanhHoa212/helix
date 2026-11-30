using System.Text.RegularExpressions;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Exercises.DTOs;
using Helix.Application.Features.QuestionCatalog;

namespace Helix.Application.Features.Exercises;

// Turns AI extraction output into exercise questions. Nothing the model says is trusted as-is: kinds, options and
// answer keys are reshaped to ExerciseRules, and a key is only labelled "source" when its quotation is in the file.
public static partial class ExerciseExtraction
{
    public const string OriginSource = "source";
    public const string OriginAi = "ai";
    public const int BatchCharacters = 24000;
    public const string TextMethod = "text";
    public const string ImageMethod = "docx-image";
    public const string ExpectedAnswerPrefix = "Expected answer: ";

    [GeneratedRegex(@"(answers?|key|correct|answer-mark|đáp\s*án|dap\s*an)", RegexOptions.IgnoreCase)]
    private static partial Regex KeyWord();

    // Text sections grouped into AI requests of bounded size, in reading order. Image pages are never sent.
    public static IReadOnlyList<int[]> Batches(IReadOnlyList<ExtractedExercisePage> pages)
    {
        var batches = new List<int[]>();
        var current = new List<int>();
        var length = 0;
        foreach (var page in pages.Where(p => p.Method != ImageMethod && p.Text.Length > 0))
        {
            if (current.Count > 0 && length + page.Text.Length > BatchCharacters)
            {
                batches.Add(current.ToArray());
                current.Clear();
                length = 0;
            }
            current.Add(page.Number);
            length += page.Text.Length;
        }
        if (current.Count > 0) batches.Add(current.ToArray());
        return batches;
    }

    public static string Stem(ExerciseQuestionDto question) =>
        question.Prompt.Length <= 90 ? question.Prompt : question.Prompt[..90];

    private static string Fingerprint(string prompt, IEnumerable<string> options, string? context) =>
        CatalogEvidenceText.Normalize(prompt) + "|" + string.Join("|", options.Select(CatalogEvidenceText.Normalize)) +
        "|" + CatalogEvidenceText.Normalize(context ?? "");

    public static IReadOnlyList<ExerciseQuestionDto> Map(IReadOnlyList<ExtractedExerciseQuestion> extracted,
        IReadOnlyList<ExerciseQuestionDto> existing, IReadOnlyList<ExtractedExercisePage> batchPages, int pageCount)
    {
        var corpus = string.Join("\n", batchPages.Select(p => p.Text));
        var normalizedCorpus = CatalogEvidenceText.Normalize(corpus);
        var seen = existing.Select(q => Fingerprint(q.Prompt, q.Options.Select(o => o.Text), q.Context)).ToHashSet(StringComparer.Ordinal);
        var usedIds = existing.Select(q => q.Id).ToHashSet(StringComparer.Ordinal);
        var next = existing.Count + 1;
        var fallbackPage = batchPages.Count > 0 ? batchPages[0].Number : 1;
        var result = new List<ExerciseQuestionDto>();
        foreach (var raw in extracted)
        {
            if (existing.Count + result.Count >= ExerciseRules.MaxQuestions) break;
            if (raw is null) continue;
            var page = raw.SourcePage >= 1 && raw.SourcePage <= pageCount ? raw.SourcePage : fallbackPage;
            var question = Shape(raw, normalizedCorpus, corpus, page);
            if (question is null) continue;
            if (!seen.Add(Fingerprint(question.Prompt, question.Options.Select(o => o.Text), question.Context))) continue;
            string id;
            do id = $"q{next++}"; while (!usedIds.Add(id));
            result.Add(question with { Id = id });
        }
        return result;
    }

    private static string Clip(string? text, int max)
    {
        var value = (text ?? "").Replace("\0", "").Trim();
        return value.Length <= max ? value : value[..max];
    }

    internal static string? NormalizeKind(string? kind) =>
        (kind ?? "").Replace("_", "").Replace("-", "").Replace(" ", "").ToLowerInvariant() switch
        {
            "singlechoice" or "mcq" => "SingleChoice",
            "multiplechoice" or "multipleanswers" or "multiselect" => "MultipleChoice",
            "truefalse" => "TrueFalse",
            "shortanswer" => "ShortAnswer",
            "fillblank" or "fillintheblank" or "fillintheblanks" or "gapfill" or "cloze" => "FillBlank",
            "essay" or "writing" or "openended" => "Essay",
            _ => null
        };

    // A heading line of its own ("ĐÁP ÁN", "Answer key"), or one the key follows on the same line ("Đáp án: 1-B 2-C").
    [GeneratedRegex(@"^\W*(?:answer\s*keys?|answers?|keys?|đáp\s*án|dap\s*an|key\s*to\s*the\s*test)(?:\W*$|\s*[:：])", RegexOptions.IgnoreCase | RegexOptions.Multiline)]
    private static partial Regex KeySectionHeading();

    [GeneratedRegex(@"[\p{L}\p{N}]+")]
    private static partial Regex Token();

    // The quotation appears after the last answer-key heading of the batch.
    private static bool InKeySection(string corpus, string quote, string normalizedQuote, IReadOnlyList<string> answers)
    {
        var headings = KeySectionHeading().Matches(corpus);
        if (headings.Count == 0) return false;
        var section = corpus[headings[^1].Index..];
        if (normalizedQuote.Length >= 3)
            return CatalogEvidenceText.Normalize(section).Contains(normalizedQuote, StringComparison.Ordinal);
        // A key line such as "1. B" or "1-B" keeps only two characters once punctuation is dropped, too short to compare
        // as text. It counts when its item number and key appear as whole tokens on one line of the key section (so
        // "11. B" or "1. BC" do not match) and the key is the answer that was taken.
        var tokens = Token().Matches(quote).Select(m => m.Value).ToList();
        if (tokens.Count != 2 || !tokens[0].All(char.IsAsciiDigit) ||
            !answers.Any(a => string.Equals(a, tokens[1], StringComparison.OrdinalIgnoreCase))) return false;
        var line = $@"(?<![\p{{L}}\p{{N}}]){Regex.Escape(tokens[0])}[^\p{{L}}\p{{N}}\r\n]*{Regex.Escape(tokens[1])}(?![\p{{L}}\p{{N}}])";
        return Regex.IsMatch(section, line, RegexOptions.IgnoreCase | RegexOptions.CultureInvariant, TimeSpan.FromSeconds(1));
    }

    private static ExerciseQuestionDto? Shape(ExtractedExerciseQuestion raw, string normalizedCorpus, string corpus, int page)
    {
        var kind = NormalizeKind(raw.Kind);
        var prompt = Clip(raw.Prompt, 10000);
        if (kind is null || prompt.Length == 0) return null;
        var context = Clip(raw.Context, 30000);
        var explanation = Clip(raw.Explanation, 9000);
        var answers = (raw.AcceptedAnswers ?? []).Select(a => Clip(a, 2000)).Where(a => a.Length > 0)
            .Distinct(StringComparer.Ordinal).Take(20).ToList();
        var options = new List<ExerciseOptionDto>();
        if (kind is "SingleChoice" or "MultipleChoice" or "TrueFalse")
        {
            var ids = new HashSet<string>(StringComparer.Ordinal);
            foreach (var option in raw.Options ?? [])
            {
                var text = Clip(option?.Text, 5000);
                var id = Clip(option?.Id, 64).Replace(",", "").Trim();
                if (text.Length == 0) continue;
                if (id.Length == 0 || !ids.Add(id))
                {
                    id = ((char)('A' + options.Count)).ToString();
                    if (!ids.Add(id)) continue;
                }
                options.Add(new(id, text));
            }
            if (kind == "TrueFalse" && options.Count != 2)
            {
                // The editor and student page expect exactly two statements for true/false.
                var key = answers.FirstOrDefault()?.ToLowerInvariant();
                // Same option IDs as the mentor editor uses for a new true/false question.
                options = [new("true", "True"), new("false", "False")];
                answers = key is "t" or "true" or "đúng" ? ["true"] : key is "f" or "false" or "sai" ? ["false"] : [];
            }
            if (options.Count < 2)
            {
                // A choice question without usable options is still a question; keep it as a written answer.
                kind = answers.Count > 0 ? "ShortAnswer" : "Essay";
                options = [];
            }
            else
            {
                if (options.Count > 8) options = options.Take(8).ToList();
                // Keys may arrive as labels ("B") or as option text; both resolve to the option ID.
                answers = answers
                    .Select(a => options.FirstOrDefault(o => string.Equals(o.Id, a, StringComparison.OrdinalIgnoreCase))?.Id
                        ?? options.FirstOrDefault(o => string.Equals(o.Text, a, StringComparison.OrdinalIgnoreCase))?.Id)
                    .Where(a => a is not null).Select(a => a!).Distinct(StringComparer.Ordinal).ToList();
                if (kind == "SingleChoice" && answers.Count > 1) kind = "MultipleChoice";
                if (kind == "TrueFalse" && answers.Count > 1) answers = [];
            }
        }
        var hasKey = answers.Count > 0;
        if (kind is "Essay" or "FillBlank" && answers.Count > 0)
        {
            // Manually graded types cannot carry an automatic key; keep the expected answer visible to the mentor.
            var expected = ExpectedAnswerPrefix + string.Join(" / ", answers);
            explanation = explanation.Length == 0 ? expected : expected + "\n" + explanation;
            answers = [];
        }
        string? origin = null;
        string? evidence = null;
        if (hasKey)
        {
            var quote = Clip(raw.AnswerEvidenceQuote, 2000);
            var normalizedQuote = CatalogEvidenceText.Normalize(quote);
            // A key counts as the document's when the quotation names it as a key, or sits in the answer-key section
            // ("ANSWER KEY", "Đáp án"...) at the end of the file, where lines like "12. B" carry no key word.
            var fromDocument = string.Equals(raw.AnswerSource, "document", StringComparison.OrdinalIgnoreCase) &&
                (normalizedQuote.Length >= 3 && KeyWord().IsMatch(quote) &&
                        (normalizedCorpus.Contains(normalizedQuote, StringComparison.Ordinal) || CatalogEvidenceText.IsSupportedBy(corpus, quote))
                    || InKeySection(corpus, quote, normalizedQuote, answers));
            origin = fromDocument ? OriginSource : OriginAi;
            evidence = fromDocument ? quote : null;
        }
        return new ExerciseQuestionDto("pending", kind, prompt, context, options, answers, 1, page,
            Reviewed: false, Image: null, Explanation: explanation.Length == 0 ? null : explanation,
            SourceAnswerEvidence: evidence, Audio: null, AnswerOrigin: origin);
    }
}
