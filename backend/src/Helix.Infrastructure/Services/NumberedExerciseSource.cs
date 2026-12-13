using System.Text.RegularExpressions;
using Helix.Application.Contracts.Services;

namespace Helix.Infrastructure.Services;

/// <summary>Independent source inventory. Only explicit question headers are counted, never answer-key rows.</summary>
internal static partial class NumberedExerciseSource
{
    internal sealed record Item(string Number, string Prompt, string Text, int Page);
    [GeneratedRegex(@"^\s*(?:Question|Câu|Cau)\s+(\d{1,6})\s*[.:)]\s*(.+)$", RegexOptions.IgnoreCase | RegexOptions.Multiline)]
    private static partial Regex Header();
    [GeneratedRegex(@"^\s*([A-H])\s*[.)]\s*(.+)$", RegexOptions.Multiline)]
    private static partial Regex Option();
    [GeneratedRegex(@"^\s*(?:Answer|Key|Đáp án|Dap an)\s*:\s*([A-H](?:\s*[,;/]\s*[A-H])*)\s*$", RegexOptions.IgnoreCase | RegexOptions.Multiline)]
    private static partial Regex Answer();
    [GeneratedRegex(@"^\s*Explanation\s*:\s*(.+)$", RegexOptions.IgnoreCase | RegexOptions.Multiline)]
    private static partial Regex Explanation();
    [GeneratedRegex(@"[^\p{L}\p{N}]+")]
    private static partial Regex Separators();
    // Title lines that hold no question: a level heading, with or without its skill ("Level A1", "Grammar: Level A1"), the
    // question count and focus, and the note lines under a key.
    [GeneratedRegex(@"^(?:(?:(?:(?:Grammar|Vocabulary|Reading|Listening|Speaking|Writing|Pronunciation)\s*[:\-–]\s*)?Level\s+(?:Pre-?A1|[ABC][12]))|(?:\d+\s+questions?\..*)|(?:(?:Explanation|Detail label|Context topic)\s*:.*))$", RegexOptions.IgnoreCase)]
    private static partial Regex Metadata();
    internal static string Normalize(string value) => Separators().Replace(value.ToLowerInvariant()
        .Replace("<u>", "").Replace("</u>", "").Replace("<answer-mark>", "").Replace("</answer-mark>", ""), " ").Trim();

    // A shared passage or task instruction before the first item must go through the context-aware AI reader.
    internal static bool Standalone(ExerciseExtractionRequest request)
    {
        var text = string.Join("\n", request.Sources.Select(s => s.Text));
        var first = Header().Match(text);
        return first.Success && OnlyMetadata(text[..first.Index]);
    }
    private static bool OnlyMetadata(string text) => text.Split('\n').All(line =>
        string.IsNullOrWhiteSpace(line) || Metadata().IsMatch(line.Trim()));

    internal static IReadOnlyList<Item> Inventory(ExerciseExtractionRequest request)
    {
        var text = string.Join("\n", request.Sources.Select(s => s.Text.Replace("\r\n", "\n")));
        var headers = Header().Matches(text);
        return headers.Select((h, i) =>
        {
            var block = text[h.Index..(i + 1 < headers.Count ? headers[i + 1].Index : text.Length)];
            var option = Option().Match(block);
            var localHeader = Header().Match(block);
            var continuation = option.Success ? block[(localHeader.Index + localHeader.Length)..option.Index].Trim() : "";
            var prompt = h.Groups[2].Value.Trim() + (continuation.Length > 0 ? "\n" + continuation : "");
            return new Item(h.Groups[1].Value, prompt, block, PageAt(request.Sources, h.Index));
        }).ToArray();
    }
    private static int PageAt(IReadOnlyList<ExerciseExtractionSource> sources, int offset)
    {
        foreach (var source in sources)
        {
            if (offset < source.Text.Replace("\r\n", "\n").Length + 1) return source.Page;
            offset -= source.Text.Replace("\r\n", "\n").Length + 1;
        }
        return sources.LastOrDefault()?.Page ?? 1;
    }
    internal static IReadOnlyList<ExtractedExerciseQuestion>? ReadKeyedChoices(IReadOnlyList<Item> items)
    {
        if (items.Count == 0) return null;
        var result = new List<ExtractedExerciseQuestion>();
        foreach (var item in items)
        {
            var options = Option().Matches(item.Text);
            var keys = Answer().Matches(item.Text);
            // Ambiguous or mixed layouts fall back to AI plus the independent coverage check.
            if (options.Count is < 2 or > 8 || keys.Count != 1 || options.Select(o => o.Groups[1].Value).Distinct().Count() != options.Count)
                return null;
            if (keys[0].Index < options[^1].Index) return null;
            if (!OnlyMetadata(item.Text[(keys[0].Index + keys[0].Length)..])) return null;
            var answers = Regex.Split(keys[0].Groups[1].Value.ToUpperInvariant(), @"\s*[,;/]\s*").Distinct().ToArray();
            if (answers.Any(a => !options.Any(o => o.Groups[1].Value == a))) return null;
            var explanation = Explanation().Match(item.Text);
            result.Add(new(answers.Length == 1 ? "SingleChoice" : "MultipleChoice", item.Prompt, "",
                options.Select((o, index) =>
                {
                    var end = index + 1 < options.Count ? options[index + 1].Index : keys[0].Index;
                    var continued = item.Text[(o.Index + o.Length)..end].Trim();
                    return new ExtractedExerciseOption(o.Groups[1].Value, o.Groups[2].Value.Trim() + (continued.Length > 0 ? "\n" + continued : ""));
                }).ToArray(),
                answers, "document", keys[0].Value.Trim(), explanation.Success ? explanation.Groups[1].Value.Trim() : null, item.Page));
        }
        return result;
    }
    internal static IReadOnlyList<Item> Missing(IReadOnlyList<Item> items, IReadOnlyList<ExtractedExerciseQuestion> questions)
    {
        var counts = questions.GroupBy(q => Normalize(q.Prompt ?? "")).ToDictionary(g => g.Key, g => g.Count());
        return items.Where(item =>
        {
            var key = Normalize(item.Prompt);
            if (!counts.TryGetValue(key, out var count) || count == 0) return true;
            counts[key]--; return false;
        }).ToArray();
    }
}
