using System.Text.RegularExpressions;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Exercises.DTOs;

namespace Helix.Application.Features.Exercises;

/// <summary>Conservative layout adapter for explicitly labelled odd-one-out rows; never supplies a key.</summary>
public static partial class ExerciseLayoutParser
{
    [GeneratedRegex(@"^([A-H])\s*[:.)]\s*(.+)$")]
    private static partial Regex Label();

    public static IReadOnlyList<ExerciseQuestionDto> Suggest(ExtractedExercisePage page)
    {
        if (page.Blocks is null) return [];
        var blocks = page.Blocks.Where(b => b.Box.Count == 4 && b.Box.All(p => p.Count == 2 && p.All(v => double.IsFinite(v) && v >= 0 && v <= 1)))
            .Select(b => new Block(b.Text.Trim(), b.Box.Min(p => p[0]), b.Box.Min(p => p[1]), b.Box.Max(p => p[0]), b.Box.Max(p => p[1])))
            .Where(b => b.Right > b.X && b.Bottom > b.Y).ToList();
        var heading = blocks.FirstOrDefault(b => b.Text.Contains("odd one out", StringComparison.OrdinalIgnoreCase));
        if (heading is null) return [];
        // Only consume this explicit section, never cross into the next exercise/answer section.
        var boundary = blocks.Where(b => b.Y > heading.Bottom &&
            (b.Text.StartsWith("Exercise", StringComparison.OrdinalIgnoreCase) ||
             b.Text.StartsWith("Answer", StringComparison.OrdinalIgnoreCase) ||
             b.Text.StartsWith("Key", StringComparison.OrdinalIgnoreCase)))
            .Select(b => b.Y).DefaultIfEmpty(1).Min();
        var section = blocks.Where(b => b.Y > heading.Bottom && b.Bottom < boundary).ToList();
        var starts = section.Where(b => Label().Match(b.Text) is { Success: true } m && m.Groups[1].Value == "A")
            .OrderBy(b => b.Y).ToList();
        var result = new List<ExerciseQuestionDto>();
        for (var index = 0; index < starts.Count; index++)
        {
            var start = starts[index];
            var end = index + 1 < starts.Count ? starts[index + 1].Y - .002 : boundary;
            var row = section.Where(b => b.Y >= start.Y - .012 && b.Y < end).ToList();
            var labelled = row.Where(b => Label().IsMatch(b.Text) && Math.Abs(b.Y - start.Y) < .025).OrderBy(b => b.X).ToList();
            if (labelled.Count is < 2 or > 8 || !labelled.Select(b => Label().Match(b.Text).Groups[1].Value)
                    .SequenceEqual(Enumerable.Range(0, labelled.Count).Select(i => ((char)('A' + i)).ToString()))) continue;
            var options = new List<ExerciseOptionDto>();
            var bottom = labelled.Max(b => b.Bottom);
            foreach (var cell in labelled)
            {
                var match = Label().Match(cell.Text);
                var continuation = row.Where(b => !Label().IsMatch(b.Text) && b.Y >= cell.Bottom - .003 &&
                    b.Bottom <= labelled.Max(c => c.Bottom) + .025 && Math.Abs(b.X - cell.X) < .06)
                    .OrderBy(b => b.Y).ToList();
                var text = string.Join(" ", new[] { match.Groups[2].Value }.Concat(continuation.Select(b => b.Text)));
                if (continuation.Count > 0) bottom = Math.Max(bottom, continuation.Max(b => b.Bottom));
                options.Add(new(match.Groups[1].Value, text));
            }
            var top = Math.Max(0, labelled.Min(b => b.Y) - .006);
            var cropBottom = Math.Min(end, bottom + .006);
            result.Add(new($"layout-{page.Number}-{index + 1}", "SingleChoice", "Circle the odd one out.", "",
                options, [], 1, page.Number, false, new(page.Number, 0, (decimal)top, 1, (decimal)(cropBottom - top))));
        }
        return result;
    }

    private sealed record Block(string Text, double X, double Y, double Right, double Bottom);
}
