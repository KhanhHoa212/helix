using Helix.Application.Features.AiFeedback.DTOs;

namespace Helix.Application.Features.AiFeedback.Helpers;

/// <summary>
/// Resolves 0-based non-overlapping character spans [StartIndex, EndIndex) inside a student's raw essay answer
/// for each reported mistake, preferring whole-word boundaries when the quoted excerpt begins/ends with a word char.
/// </summary>
public static class EssayErrorLocator
{
    public static IReadOnlyList<EssayErrorDto>? Locate(string? studentAnswer, IReadOnlyList<EssayErrorDto>? errors)
    {
        if (string.IsNullOrEmpty(studentAnswer) || errors is null || errors.Count == 0)
        {
            return errors;
        }

        var used = new List<(int Start, int End)>();
        var located = new List<EssayErrorDto>(errors.Count);

        foreach (var err in errors)
        {
            var target = err.Original.Trim();
            if (target.Length == 0)
            {
                located.Add(err);
                continue;
            }

            if (err.StartIndex is { } start && err.EndIndex is { } end &&
                start >= 0 && end <= studentAnswer.Length && end > start &&
                !Overlaps(used, start, end) &&
                string.Equals(studentAnswer[start..end], target, StringComparison.Ordinal))
            {
                used.Add((start, end));
                located.Add(err);
                continue;
            }

            var match = FindNonOverlappingSpan(studentAnswer, target, used, requireWordBoundaries: true)
                ?? FindNonOverlappingSpan(studentAnswer, target, used, requireWordBoundaries: false);

            if (match is { } span)
            {
                used.Add(span);
                located.Add(err with { StartIndex = span.Start, EndIndex = span.End });
            }
            else
            {
                located.Add(err);
            }
        }

        return located
            .OrderBy(e => e.StartIndex ?? int.MaxValue)
            .ToList();
    }

    private static (int Start, int End)? FindNonOverlappingSpan(
        string text,
        string target,
        List<(int Start, int End)> used,
        bool requireWordBoundaries)
    {
        var checkStartBoundary = requireWordBoundaries && IsWordChar(target[0]);
        var checkEndBoundary = requireWordBoundaries && IsWordChar(target[^1]);

        var pos = text.IndexOf(target, 0, StringComparison.Ordinal);
        while (pos != -1)
        {
            var end = pos + target.Length;
            var startOk = !checkStartBoundary || pos == 0 || !IsWordChar(text[pos - 1]);
            var endOk = !checkEndBoundary || end == text.Length || !IsWordChar(text[end]);
            if (startOk && endOk && !Overlaps(used, pos, end))
            {
                return (pos, end);
            }

            pos = text.IndexOf(target, pos + 1, StringComparison.Ordinal);
        }

        return null;
    }

    private static bool Overlaps(List<(int Start, int End)> used, int start, int end)
    {
        foreach (var (uStart, uEnd) in used)
        {
            if (Math.Max(uStart, start) < Math.Min(uEnd, end))
            {
                return true;
            }
        }
        return false;
    }

    private static bool IsWordChar(char c) =>
        (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || c == '_';
}
