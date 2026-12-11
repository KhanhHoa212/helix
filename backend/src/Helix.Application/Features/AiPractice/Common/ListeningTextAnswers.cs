using System.Text.RegularExpressions;

namespace Helix.Application.Features.AiPractice.Common;

/// <summary>
/// How a typed answer (a gap-fill word, a dictation sentence) is compared with what the speaker said. The browser runs
/// the same rules (listeningText.ts) to say right or wrong at once; the server's grade is the one that is saved, so the
/// two must stay identical: change both, and their tests, together.
/// </summary>
/// <remarks>
/// What does not count as a mistake: capitals, punctuation, curly or straight apostrophes, a contraction written out
/// or typed without its apostrophe ("don't" = "do not" = "dont"), a number in figures or in words ("thirteen" = "13", "1,000" = "thousand"), and one slipped
/// letter in a word of five letters or more ("colour" = "color", "remeber" = "remember"). Short words and numbers must be
/// exact, so "thirteen" and "thirty" stay different: telling them apart is the listening. So must a final "s" or "d"
/// ("answer" is not "answers", "close" is not "closed"): it changes the word, and hearing it is part of the test.
/// </remarks>
public static partial class ListeningTextAnswers
{
    /// <summary>A word as the speaker's text and the student's typing are split: a number with thousands commas, or letters, digits and apostrophes.</summary>
    [GeneratedRegex(@"[0-9]{1,3}(?:,[0-9]{3})+|[\p{L}\p{Nd}'’‘`]+")]
    private static partial Regex WordPattern();

    private static readonly Dictionary<string, string[]> WholeContractions = new(StringComparer.Ordinal)
    {
        ["can't"] = ["can", "not"],
        ["won't"] = ["will", "not"],
        ["shan't"] = ["shall", "not"],
        ["i'm"] = ["i", "am"],
        ["let's"] = ["let", "us"],
        ["it's"] = ["it", "is"],
        ["that's"] = ["that", "is"],
        ["what's"] = ["what", "is"],
        ["there's"] = ["there", "is"],
        ["here's"] = ["here", "is"],
        ["he's"] = ["he", "is"],
        ["she's"] = ["she", "is"],
        ["who's"] = ["who", "is"],
        ["where's"] = ["where", "is"],
        ["how's"] = ["how", "is"]
    };

    /// <summary>
    /// Contractions typed without their apostrophe, as students often do (on a phone above all). Only forms that are not
    /// also a common word: "were", "well", "ill" and "lets" are left alone.
    /// </summary>
    private static readonly Dictionary<string, string> BareContractions = new(StringComparer.Ordinal)
    {
        ["dont"] = "don't",
        ["doesnt"] = "doesn't",
        ["didnt"] = "didn't",
        ["isnt"] = "isn't",
        ["arent"] = "aren't",
        ["wasnt"] = "wasn't",
        ["werent"] = "weren't",
        ["havent"] = "haven't",
        ["hasnt"] = "hasn't",
        ["hadnt"] = "hadn't",
        ["couldnt"] = "couldn't",
        ["wouldnt"] = "wouldn't",
        ["shouldnt"] = "shouldn't",
        ["mustnt"] = "mustn't",
        ["cant"] = "can't",
        ["wont"] = "won't",
        ["im"] = "i'm",
        ["ive"] = "i've",
        ["youre"] = "you're",
        ["youve"] = "you've",
        ["youll"] = "you'll",
        ["youd"] = "you'd",
        ["theyre"] = "they're",
        ["theyve"] = "they've",
        ["theyll"] = "they'll",
        ["weve"] = "we've",
        ["thats"] = "that's",
        ["whats"] = "what's",
        ["theres"] = "there's",
        ["heres"] = "here's",
        ["whos"] = "who's",
        ["wheres"] = "where's",
        ["its"] = "it's"
    };

    private static readonly (string Suffix, string Word)[] SuffixContractions =
    [
        ("n't", "not"),
        ("'re", "are"),
        ("'ll", "will"),
        ("'ve", "have"),
        ("'d", "would"),
        ("'m", "am")
    ];

    private static readonly Dictionary<string, string> NumberWords = new(StringComparer.Ordinal)
    {
        ["zero"] = "0", ["one"] = "1", ["two"] = "2", ["three"] = "3", ["four"] = "4", ["five"] = "5",
        ["six"] = "6", ["seven"] = "7", ["eight"] = "8", ["nine"] = "9", ["ten"] = "10", ["eleven"] = "11",
        ["twelve"] = "12", ["thirteen"] = "13", ["fourteen"] = "14", ["fifteen"] = "15", ["sixteen"] = "16",
        ["seventeen"] = "17", ["eighteen"] = "18", ["nineteen"] = "19", ["twenty"] = "20", ["thirty"] = "30",
        ["forty"] = "40", ["fifty"] = "50", ["sixty"] = "60", ["seventy"] = "70", ["eighty"] = "80",
        ["ninety"] = "90", ["hundred"] = "100", ["thousand"] = "1000"
    };

    /// <summary>The words of a text as they are spoken, each as one or more comparable tokens.</summary>
    public static IReadOnlyList<SpokenWord> Words(string? text) =>
        WordPattern().Matches(text ?? string.Empty)
            .Select(m => new SpokenWord(m.Value, m.Index, m.Length, TokensOfWord(m.Value)))
            .Where(w => w.Tokens.Count > 0)
            .ToList();

    /// <summary>The comparable tokens of a whole text.</summary>
    public static IReadOnlyList<string> Tokens(string? text) => Words(text).SelectMany(w => w.Tokens).ToList();

    /// <summary>One word, lower case, apostrophes made straight, contractions written out, number words as figures.</summary>
    public static IReadOnlyList<string> TokensOfWord(string word)
    {
        var w = word.ToLowerInvariant().Replace('’', '\'').Replace('‘', '\'').Replace('`', '\'').Trim('\'');
        if (w.Length == 0) return [];
        if (w[0] is >= '0' and <= '9') w = w.Replace(",", string.Empty);
        w = BareContractions.GetValueOrDefault(w, w);

        string[] parts;
        if (WholeContractions.TryGetValue(w, out var whole)) parts = whole;
        else
        {
            parts = [w.Replace("'", string.Empty)];
            foreach (var (suffix, full) in SuffixContractions)
            {
                if (w.Length > suffix.Length && w.EndsWith(suffix, StringComparison.Ordinal))
                {
                    parts = [w[..^suffix.Length].Replace("'", string.Empty), full];
                    break;
                }
            }
        }
        return parts.Where(p => p.Length > 0).Select(p => NumberWords.GetValueOrDefault(p, p)).ToList();
    }

    /// <summary>
    /// The same token, or one slipped letter in a word of five letters or more (never in a number, never a final s or d
    /// added or left out).
    /// </summary>
    public static bool SameToken(string expected, string typed)
    {
        if (expected == typed) return true;
        if (expected.Length < 5 || typed.Length < 5 || IsNumber(expected) || IsNumber(typed)) return false;
        if (DiffersOnlyByEnding(expected, typed)) return false;
        return Math.Abs(expected.Length - typed.Length) <= 1 && EditDistance(expected, typed) <= 1;
    }

    /// <summary>"answers" for "answer", "closed" for "close": a plural or past ending heard or missed, not a typo.</summary>
    private static bool DiffersOnlyByEnding(string a, string b)
    {
        var (shorter, longer) = a.Length < b.Length ? (a, b) : (b, a);
        return longer.Length == shorter.Length + 1 &&
               longer.StartsWith(shorter, StringComparison.Ordinal) &&
               longer[^1] is 's' or 'd';
    }

    /// <summary>A gap is right when what was typed is exactly the missing word (one token), give or take the allowances.</summary>
    public static bool GapMatches(string expected, string? typed)
    {
        var want = Tokens(expected);
        var got = Tokens(typed);
        return want.Count > 0 && want.Count == got.Count && want.Zip(got).All(p => SameToken(p.First, p.Second));
    }

    /// <summary>A dictation of <paramref name="words"/> tokens may have this many wrong, missing or extra words: one in six.</summary>
    public static int AllowedDictationMistakes(int words) => words / 6;

    /// <summary>Wrong, missing and extra words in a dictation (word-level edit distance, with the allowances above).</summary>
    public static int DictationMistakes(string target, string? typed) => TokenEditDistance(Tokens(target), Tokens(typed));

    /// <summary>A dictation is right when something was typed and it has no more mistakes than allowed.</summary>
    public static bool DictationMatches(string target, string? typed)
    {
        var want = Tokens(target);
        var got = Tokens(typed);
        return want.Count > 0 && got.Count > 0 && TokenEditDistance(want, got) <= AllowedDictationMistakes(want.Count);
    }

    internal static bool IsNumber(string token) => token.All(char.IsDigit);

    private static int TokenEditDistance(IReadOnlyList<string> want, IReadOnlyList<string> got)
    {
        var previous = new int[got.Count + 1];
        var current = new int[got.Count + 1];
        for (var j = 0; j <= got.Count; j++) previous[j] = j;
        for (var i = 1; i <= want.Count; i++)
        {
            current[0] = i;
            for (var j = 1; j <= got.Count; j++)
            {
                var substitute = previous[j - 1] + (SameToken(want[i - 1], got[j - 1]) ? 0 : 1);
                current[j] = Math.Min(substitute, Math.Min(previous[j] + 1, current[j - 1] + 1));
            }
            (previous, current) = (current, previous);
        }
        return previous[got.Count];
    }

    internal static int EditDistance(string a, string b)
    {
        var previous = new int[b.Length + 1];
        var current = new int[b.Length + 1];
        for (var j = 0; j <= b.Length; j++) previous[j] = j;
        for (var i = 1; i <= a.Length; i++)
        {
            current[0] = i;
            for (var j = 1; j <= b.Length; j++)
            {
                var substitute = previous[j - 1] + (a[i - 1] == b[j - 1] ? 0 : 1);
                current[j] = Math.Min(substitute, Math.Min(previous[j] + 1, current[j - 1] + 1));
            }
            (previous, current) = (current, previous);
        }
        return previous[b.Length];
    }
}

/// <summary>A word of a text: as written, where it is, and its comparable tokens (two for a contraction).</summary>
public sealed record SpokenWord(string Text, int Index, int Length, IReadOnlyList<string> Tokens);
