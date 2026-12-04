using System.Globalization;
using System.Text;

namespace Helix.Application.Features.ClassAssistant.Drafts;

public static class AssistantText
{
    private static readonly HashSet<string> Honorifics = new(StringComparer.Ordinal)
    {
        "co", "thay", "anh", "chi", "ban", "em", "mentor", "gv", "giang", "vien", "teacher", "mr", "mrs", "ms", "miss"
    };

    /// <summary>Lower case, no diacritics, d for the stroked d, single spaces, trimmed.</summary>
    public static string Fold(string? value)
    {
        if (string.IsNullOrWhiteSpace(value)) return string.Empty;
        var decomposed = value.Trim().ToLowerInvariant().Normalize(NormalizationForm.FormD);
        var builder = new StringBuilder(decomposed.Length);
        var lastWasSpace = false;
        foreach (var ch in decomposed)
        {
            if (CharUnicodeInfo.GetUnicodeCategory(ch) == UnicodeCategory.NonSpacingMark) continue;
            var c = ch == 'đ' ? 'd' : ch;
            if (char.IsWhiteSpace(c))
            {
                if (!lastWasSpace) builder.Append(' ');
                lastWasSpace = true;
                continue;
            }
            lastWasSpace = false;
            builder.Append(c);
        }
        return builder.ToString().Trim();
    }

    /// <summary>The folded words of a name, without forms of address such as "co" or "thay".</summary>
    public static IReadOnlyList<string> NameTokens(string? value) =>
        SplitWords(Fold(value)).Where(token => !Honorifics.Contains(token)).ToList();

    /// <summary>The folded words of any text, split on anything that is not a letter or digit.</summary>
    public static IReadOnlyList<string> Words(string? value) => SplitWords(Fold(value)).ToList();

    /// <summary>Whole words, or the start of a longer word (3+ chars), matching every query word.</summary>
    public static bool MatchesQuery(string? candidateName, string? query)
    {
        var tokens = Words(query);
        if (tokens.Count == 0) return false;
        var words = Words(candidateName);
        return tokens.All(token => words.Any(word =>
            word == token || token.Length >= 3 && word.StartsWith(token, StringComparison.Ordinal)));
    }

    private static readonly HashSet<string> CourseStopWords = new(StringComparer.Ordinal)
    {
        "lop", "khoa", "hoc", "co", "ban", "nhap", "mon", "so", "cap", "trung", "nang", "cao",
        "class", "course", "basic", "intro", "introduction", "beginner", "elementary", "intermediate", "level"
    };

    /// <summary>Count of query words matched in candidateName, used to prioritize related courses.</summary>
    public static int MatchScore(string? candidateName, string? query)
    {
        var all = Words(query);
        if (all.Count == 0) return 0;
        var core = all.Where(token => !CourseStopWords.Contains(token)).ToList();
        var tokens = core.Count > 0 ? core : all;
        var words = Words(candidateName);
        var score = 0;
        foreach (var token in tokens)
        {
            if (words.Any(word => word == token)) score += 3;
            else if (token.Length >= 3 && words.Any(word => word.StartsWith(token, StringComparison.Ordinal))) score += 2;
        }
        if (score > 0)
        {
            foreach (var extra in all.Where(CourseStopWords.Contains))
            {
                if (words.Any(word => word == extra)) score += 1;
            }
        }
        return score;
    }

    private static IEnumerable<string> SplitWords(string folded)
    {
        var token = new StringBuilder();
        foreach (var c in folded)
        {
            if (char.IsLetterOrDigit(c)) { token.Append(c); continue; }
            if (token.Length == 0) continue;
            yield return token.ToString();
            token.Clear();
        }
        if (token.Length > 0) yield return token.ToString();
    }
}
