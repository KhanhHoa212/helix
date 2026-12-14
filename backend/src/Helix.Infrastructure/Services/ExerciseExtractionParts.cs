using System.Text;
using System.Text.RegularExpressions;
using Helix.Application.Contracts.Services;

namespace Helix.Infrastructure.Services;

/// <summary>
/// Splits one extraction batch into parts that can be read by the AI at the same time. A part starts at a section
/// heading ("PART 2", "Section B", "Exercise 3", "Phần II", "IV. ..."), so a passage stays with its questions. The
/// document's answer key, when it has one at the end, is appended to every part so each part can still quote its keys.
/// A batch without headings, or too short to be worth splitting, stays in one part.
/// </summary>
internal static partial class ExerciseExtractionParts
{
    internal const int MaxParts = 4;
    internal const int MinCharactersToSplit = 2500;

    // A lone "C." or "c)" is the third answer option of a question written one option per line, not section 100: taking it
    // for a heading cut questions in half between parts.
    [GeneratedRegex(@"^\s*(?:(?:part|section|exercise|task|phần|phan|bài|bai)\s*(?:[0-9]+|[IVXLC]+|[A-H])\b|(?!c\s*[.)])[IVXLC]+\s*[.)]\s+\S)",
        RegexOptions.IgnoreCase)]
    private static partial Regex Heading();

    [GeneratedRegex(@"^\W*(?:answer\s*keys?|answers?|keys?|đáp\s*án|dap\s*an|key\s*to\s*the\s*test)\W*$", RegexOptions.IgnoreCase)]
    private static partial Regex KeyHeading();

    private sealed record Line(int Page, string Text);

    /// <summary>One part to read: the request sent to the AI and the part's own text (without the key), used to check
    /// that every returned question really comes from this part.</summary>
    internal sealed record Part(ExerciseExtractionRequest Request, string Body);

    [GeneratedRegex(@"^\s*(?:question|câu|cau)?\s*(\d{1,3})\s*(?:[.):]|[-–]\s*\d)", RegexOptions.IgnoreCase)]
    private static partial Regex Numbered();

    [GeneratedRegex(@"^\s*(\d{1,3})\s*[-–]\s*(\d{1,3})")]
    private static partial Regex NumberRange();

    internal static IReadOnlyList<Part> Split(ExerciseExtractionRequest request)
    {
        var lines = request.Sources
            .SelectMany(source => source.Text.Replace("\r\n", "\n").Split('\n').Select(text => new Line(source.Page, text)))
            .ToList();
        if (lines.Sum(line => line.Text.Length) < MinCharactersToSplit) return [Whole(request)];

        // The answer key: from the last key heading to the end, when it sits in the second half of the batch.
        var keyStart = lines.FindLastIndex(line => KeyHeading().IsMatch(line.Text));
        if (keyStart >= 0 && keyStart < lines.Count / 2) keyStart = -1;
        var body = keyStart >= 0 ? lines.Take(keyStart).ToList() : lines;
        var key = keyStart >= 0 ? lines.Skip(keyStart).ToList() : [];

        var sections = new List<List<Line>>();
        foreach (var line in body)
        {
            if (sections.Count == 0 || Heading().IsMatch(line.Text) && sections[^1].Any(l => l.Text.Trim().Length > 0))
                sections.Add([]);
            sections[^1].Add(line);
        }
        // A title or test instructions before the first heading belong to the first section.
        if (sections.Count > 1 && !Heading().IsMatch(sections[0].FirstOrDefault(l => l.Text.Trim().Length > 0)?.Text ?? ""))
        {
            sections[1].InsertRange(0, sections[0]);
            sections.RemoveAt(0);
        }
        if (sections.Count < 2) return [Whole(request)];

        var parts = Balance(sections, Math.Min(MaxParts, sections.Count));
        return parts.Select(part => new Part(
            request with { Sources = ToSources(part.Concat(KeyFor(part, key)).ToList()) },
            string.Join("\n", part.Select(line => line.Text)))).ToList();
    }

    private static Part Whole(ExerciseExtractionRequest request) =>
        new(request, string.Join("\n", request.Sources.Select(source => source.Text)));

    // Only the key lines for the item numbers in this part (plus unnumbered key lines), so the AI is never handed
    // "17. B, D" next to items it does not have and tempted to turn the key into questions.
    private static List<Line> KeyFor(List<Line> part, List<Line> key)
    {
        if (key.Count == 0) return key;
        var numbers = part.Select(line => Numbered().Match(line.Text)).Where(m => m.Success)
            .Select(m => int.Parse(m.Groups[1].Value)).ToHashSet();
        return key.Where((line, index) =>
        {
            if (index == 0) return true; // the key heading
            var range = NumberRange().Match(line.Text);
            if (range.Success)
            {
                var from = int.Parse(range.Groups[1].Value);
                var to = int.Parse(range.Groups[2].Value);
                return numbers.Any(n => n >= from && n <= to);
            }
            var number = Numbered().Match(line.Text);
            return !number.Success || numbers.Contains(int.Parse(number.Groups[1].Value));
        }).ToList();
    }

    // Consecutive sections grouped into parts of similar size, keeping reading order.
    private static List<List<Line>> Balance(List<List<Line>> sections, int count)
    {
        var total = sections.Sum(Size);
        var target = (double)total / count;
        var parts = new List<List<Line>> { new() };
        var filled = 0;
        for (var i = 0; i < sections.Count; i++)
        {
            var remainingSections = sections.Count - i;
            var remainingParts = count - parts.Count;
            if (parts[^1].Count > 0 && remainingParts > 0 && (filled + Size(sections[i]) / 2.0 > target * parts.Count || remainingSections <= remainingParts))
                parts.Add([]);
            parts[^1].AddRange(sections[i]);
            filled += Size(sections[i]);
        }
        return parts;
    }

    private static int Size(List<Line> section) => section.Sum(line => line.Text.Length + 1);

    private static ExerciseExtractionSource[] ToSources(List<Line> lines)
    {
        var sources = new List<ExerciseExtractionSource>();
        var text = new StringBuilder();
        int? page = null;
        foreach (var line in lines)
        {
            if (page is int current && current != line.Page)
            {
                sources.Add(new(current, text.ToString().TrimEnd()));
                text.Clear();
            }
            page = line.Page;
            text.Append(line.Text).Append('\n');
        }
        if (page is int last) sources.Add(new(last, text.ToString().TrimEnd()));
        return sources.ToArray();
    }
}
