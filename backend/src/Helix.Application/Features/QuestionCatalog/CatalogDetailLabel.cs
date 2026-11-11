using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;
using Helix.Application.Common.Exceptions;
using Helix.Domain.Entities;

namespace Helix.Application.Features.QuestionCatalog;

/// <summary>Normalized representation and deduplication helpers for optional question detail labels.</summary>
public static partial class CatalogDetailLabel
{
    public const int MaxLength = 60;
    public const int AiMaxLength = 40;

    public sealed record Normalized(string Label, string Key);

    /// <summary>
    /// Normalizes whitespace, strips control characters, and applies Unicode FormC.
    /// Returns null when the input is empty after normalization.
    /// </summary>
    public static string? NormalizeDisplay(string? raw)
    {
        if (string.IsNullOrWhiteSpace(raw))
            return null;

        var buffer = new StringBuilder(raw.Length);
        foreach (var ch in raw)
        {
            if (char.IsControl(ch))
            {
                if (ch is '\r' or '\n' or '\t')
                    buffer.Append(' ');
                continue;
            }
            buffer.Append(ch);
        }

        var collapsed = CollapseWhitespace().Replace(buffer.ToString().Normalize(NormalizationForm.FormC).Trim(), " ");
        return collapsed.Length == 0 ? null : collapsed;
    }

    /// <summary>
    /// Computes the deduplication and search key: FormD, diacritic-stripped, đ/Đ -> d, lowercase alphanumeric only.
    /// </summary>
    public static string ToKey(string? raw)
    {
        var normalized = NormalizeDisplay(raw);
        if (normalized is null)
            return "";

        var builder = new StringBuilder(normalized.Length);
        foreach (var ch in normalized.Replace('đ', 'd').Replace('Đ', 'D').Normalize(NormalizationForm.FormD))
        {
            if (CharUnicodeInfo.GetUnicodeCategory(ch) == UnicodeCategory.NonSpacingMark)
                continue;

            var lower = char.ToLowerInvariant(ch);
            if (char.IsLetterOrDigit(lower))
                builder.Append(lower);
        }

        var key = builder.ToString().Normalize(NormalizationForm.FormC);
        return key.Length <= MaxLength ? key : key[..MaxLength];
    }

    /// <summary>
    /// Validates and normalizes a coordinator-authored label. Returns null when empty; throws ValidationException above 60 chars.
    /// </summary>
    public static Normalized? NormalizeManualOrThrow(string? raw)
    {
        var display = NormalizeDisplay(raw);
        if (display is null)
            return null;

        if (display.Length > MaxLength)
            throw new ValidationException("DetailLabel", $"Detail label must be {MaxLength} characters or fewer.", "CATALOG_DETAIL_LABEL_TOO_LONG");

        var key = ToKey(display);
        if (key.Length == 0)
            throw new ValidationException("DetailLabel", "Detail label must include letters or numbers.", "CATALOG_DETAIL_LABEL_INVALID");

        return new(display, key);
    }

    /// <summary>
    /// Normalizes an AI-proposed label, truncating cleanly at a word boundary when exceeding <paramref name="maxLength"/>.
    /// Returns null when empty or lacking alphanumeric characters.
    /// </summary>
    public static Normalized? NormalizeForAi(string? raw, int maxLength = AiMaxLength)
    {
        var display = NormalizeDisplay(raw);
        if (display is null)
            return null;

        var boundedLimit = Math.Clamp(maxLength, 1, MaxLength);
        if (display.Length > boundedLimit)
            display = TruncateAtWord(display, boundedLimit);

        if (display.Length == 0)
            return null;

        var key = ToKey(display);
        return key.Length == 0 ? null : new(display, key);
    }

    /// <summary>
    /// Reuses the earliest canonical spelling matching the same normalized key within the same bank + skill.
    /// </summary>
    public static string ResolveCanonicalSpelling(
        IEnumerable<QuestionDetailLabel> existingInSkill,
        string candidateLabel,
        string candidateKey)
    {
        var earliest = existingInSkill
            .Where(x => string.Equals(x.LabelKey, candidateKey, StringComparison.Ordinal))
            .OrderBy(x => x.CreatedAt)
            .ThenBy(x => x.QuestionId)
            .Select(x => x.Label)
            .FirstOrDefault();

        return string.IsNullOrWhiteSpace(earliest) ? candidateLabel : earliest;
    }

    private static string TruncateAtWord(string value, int maxLength)
    {
        if (value.Length <= maxLength)
            return value;

        var cut = value.LastIndexOf(' ', maxLength);
        if (cut > 0)
            return value[..cut].TrimEnd();

        var hardCut = maxLength;
        while (hardCut > 0 && char.IsLowSurrogate(value[hardCut]))
            hardCut--;

        return value[..hardCut].TrimEnd();
    }

    [GeneratedRegex(@"\s+", RegexOptions.CultureInvariant)]
    private static partial Regex CollapseWhitespace();
}

