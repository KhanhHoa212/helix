using Helix.Application.Features.AiPractice.DTOs;
using Helix.Application.Features.AiPractice.Queries.GetListeningQuiz;

namespace Helix.Application.Features.AiPractice.Common;

/// <summary>How many sentences a dictation has at a level, how long they are, and how often each may be replayed.</summary>
public sealed record ListeningDictationProfile(int Sentences, int MinWords, int MaxWords, int MaxReplays);

/// <summary>
/// Dictation mode of listening: the student hears real sentences of a library video one at a time and types each one.
/// No AI is involved. The sentences come straight from the video's own captions and the typing is graded word by word
/// with the same allowances as the quiz (<see cref="ListeningTextAnswers"/>). Every word that is not right gets a
/// category (<see cref="Categories"/>), so the summary can say what kind of listening went wrong, not only how much.
/// </summary>
public static class ListeningDictation
{
    /// <summary>Fewer than this many usable sentences and the video cannot make a dictation.</summary>
    public const int MinSentences = 3;

    /// <summary>A sentence longer than this is too long to hold in mind after one hearing, whatever its word count.</summary>
    public const double MaxSentenceSeconds = 12;

    /// <summary>The clip starts this much before the sentence, so its first sound is not cut.</summary>
    public const double LeadSeconds = 0.2;

    /// <summary>The clip runs this much past the sentence, so its last sound is not cut.</summary>
    public const double TailSeconds = 0.3;

    // Beginners get fewer, shorter sentences and more replays. The numbers are a starting point nobody has calibrated yet.
    private static readonly ListeningDictationProfile Beginner = new(6, 4, 10, 5);
    private static readonly ListeningDictationProfile Intermediate = new(8, 5, 13, 4);
    private static readonly ListeningDictationProfile UpperIntermediate = new(8, 6, 16, 3);
    private static readonly ListeningDictationProfile Advanced = new(10, 7, 20, 3);

    /// <summary>The widest lengths used when a video has too few sentences of the level's length.</summary>
    private const int FallbackMinWords = 3;
    private const int FallbackMaxWords = 22;

    public static ListeningDictationProfile ProfileFor(string? level) => ListeningLevel.Normalize(level) switch
    {
        "A1" or "A2" => Beginner,
        "B1" => Intermediate,
        "B2" => UpperIntermediate,
        "C1" or "C2" => Advanced,
        _ => Beginner
    };

    /// <summary>What a word that is not right is counted as (see <see cref="Classify"/>).</summary>
    public static class Categories
    {
        public const string Correct = "correct";
        /// <summary>A plural, third-person or past ending heard or missed: "answer" for "answers", "close" for "closed".</summary>
        public const string Ending = "ending";
        /// <summary>A short grammar word (a, the, of, to, is, have…), the words fast speech swallows.</summary>
        public const string FunctionWord = "function_word";
        /// <summary>A number heard wrong ("thirteen" for "thirty") or left out.</summary>
        public const string Number = "number";
        /// <summary>The right word, misspelt beyond the one slipped letter that is let through.</summary>
        public const string Spelling = "spelling";
        /// <summary>A content word left out.</summary>
        public const string Missed = "missed";
        /// <summary>A different word heard.</summary>
        public const string WrongWord = "wrong_word";
        /// <summary>A typed word the sentence does not have (only in <see cref="Summarize"/>).</summary>
        public const string Extra = "extra";
    }

    /// <summary>Grammar words: the ones that are short, unstressed and run into their neighbours in real speech.</summary>
    private static readonly HashSet<string> FunctionWords = new(StringComparer.Ordinal)
    {
        "a", "an", "the", "of", "to", "in", "on", "at", "for", "from", "with", "by", "about", "as", "into", "up", "out",
        "and", "but", "or", "so", "if", "than", "that", "this", "these", "those", "there", "then",
        "is", "am", "are", "was", "were", "be", "been", "being", "have", "has", "had", "do", "does", "did",
        "will", "would", "can", "could", "shall", "should", "may", "might", "must", "not",
        "i", "you", "he", "she", "it", "we", "they", "me", "him", "her", "us", "them",
        "my", "your", "his", "its", "our", "their", "some", "any", "just", "very", "too"
    };

    /// <summary>
    /// The sentences of the dictation, in video order: real sentences of the covered transcript whose length suits the
    /// level, spread over the video. The video is cut into as many equal parts as there are sentences to give and one
    /// sentence is drawn at random from each part, so every try is different but still runs from start to end.
    /// </summary>
    public static IReadOnlyList<TranscriptSentenceDto> Pick(
        IReadOnlyList<TranscriptSentenceDto> covered, ListeningDictationProfile profile, Random random)
    {
        var usable = Usable(covered, profile.MinWords, profile.MaxWords);
        if (usable.Count < profile.Sentences)
            usable = Usable(covered, Math.Min(profile.MinWords, FallbackMinWords), Math.Max(profile.MaxWords, FallbackMaxWords));
        if (usable.Count <= profile.Sentences) return usable;

        var count = profile.Sentences;
        var picked = new List<TranscriptSentenceDto>(count);
        for (var part = 0; part < count; part++)
        {
            var from = part * usable.Count / count;
            var to = (part + 1) * usable.Count / count;
            picked.Add(usable[random.Next(from, to)]);
        }
        return picked;
    }

    private static List<TranscriptSentenceDto> Usable(IReadOnlyList<TranscriptSentenceDto> covered, int minWords, int maxWords) =>
        covered
            .Where(s =>
            {
                // "[Music]", "(laughs)": sounds, not words to type.
                if (s.Text.IndexOfAny(['[', ']', '(', ')']) >= 0) return false;
                if (s.EndSeconds - s.StartSeconds is <= 0 or > MaxSentenceSeconds) return false;
                if (ListeningQuizRules.LooksVietnamese(s.Text)) return false;
                var words = ListeningTextAnswers.Tokens(s.Text).Count;
                return words >= minWords && words <= maxWords;
            })
            .ToList();

    /// <summary>
    /// Where the clip of <paramref name="sentence"/> starts and ends: a little before and after it, never into the
    /// sentence before or after it.
    /// </summary>
    public static (double Start, double End) ClipOf(IReadOnlyList<TranscriptSentenceDto> all, TranscriptSentenceDto sentence)
    {
        var index = -1;
        for (var i = 0; i < all.Count; i++)
            if (all[i].Id == sentence.Id) { index = i; break; }
        var previousEnd = index > 0 ? all[index - 1].EndSeconds : 0;
        var nextStart = index >= 0 && index < all.Count - 1 ? all[index + 1].StartSeconds : double.MaxValue;

        var start = Math.Min(sentence.StartSeconds, Math.Max(sentence.StartSeconds - LeadSeconds, previousEnd));
        var end = Math.Max(sentence.EndSeconds, Math.Min(sentence.EndSeconds + TailSeconds, nextStart));
        return (Math.Max(0, Math.Round(start, 2)), Math.Round(end, 2));
    }

    // Costs of the alignment that pairs typed words with the sentence's words. A word typed in another's place costs
    // less when the two look alike (an ending, a misspelling), so "walk" pairs with "walks" rather than with the next
    // word; a missed word plus an extra one costs more than one wrong word, so a wrong word stays one mistake.
    private const int SameCost = 0;
    private const int AlikeCost = 2;
    private const int OtherWordCost = 3;
    private const int GapCost = 2;

    /// <summary>
    /// Grades one typed sentence word by word. The typed words are lined up with the sentence's words (an alignment that
    /// prefers pairing words that look alike); each word of the sentence is then right, or a mistake of some category,
    /// and every typed word paired with nothing is an extra. Whether the sentence is right is the quiz's dictation rule
    /// (<see cref="ListeningTextAnswers.DictationMatches"/>: at most one mistake in six words), so the browser and the
    /// quiz agree with it.
    /// </summary>
    public static ListeningDictationSentenceResultDto Grade(
        string id, string target, string? typed, int replays = 0, bool hintUsed = false)
    {
        var want = ListeningTextAnswers.Tokens(target);
        var got = ListeningTextAnswers.Tokens(typed);

        int Pair(int i, int j) =>
            ListeningTextAnswers.SameToken(want[i], got[j]) ? SameCost
            : LookAlike(want[i], got[j]) ? AlikeCost
            : OtherWordCost;

        var table = new int[want.Count + 1, got.Count + 1];
        for (var i = 0; i <= want.Count; i++) table[i, 0] = i * GapCost;
        for (var j = 0; j <= got.Count; j++) table[0, j] = j * GapCost;
        for (var i = 1; i <= want.Count; i++)
        for (var j = 1; j <= got.Count; j++)
            table[i, j] = Math.Min(
                table[i - 1, j - 1] + Pair(i - 1, j - 1),
                Math.Min(table[i - 1, j] + GapCost, table[i, j - 1] + GapCost));

        // Walk back from the end, preferring a word against a word, so a typo stays a typo and not a miss plus an extra.
        var marks = new ListeningDictationWordDto[want.Count];
        var extra = new List<string>();
        int a = want.Count, b = got.Count;
        while (a > 0 || b > 0)
        {
            if (a > 0 && b > 0 && table[a, b] == table[a - 1, b - 1] + Pair(a - 1, b - 1))
            {
                var same = ListeningTextAnswers.SameToken(want[a - 1], got[b - 1]);
                marks[a - 1] = new(want[a - 1], got[b - 1], same ? Categories.Correct : Classify(want[a - 1], got[b - 1]));
                a--;
                b--;
            }
            else if (a > 0 && table[a, b] == table[a - 1, b] + GapCost)
            {
                marks[a - 1] = new(want[a - 1], null, Classify(want[a - 1], null));
                a--;
            }
            else
            {
                extra.Add(got[b - 1]);
                b--;
            }
        }
        extra.Reverse();

        return new ListeningDictationSentenceResultDto(
            id,
            target,
            typed?.Trim() ?? string.Empty,
            ListeningTextAnswers.DictationMatches(target, typed),
            marks.Count(m => m.Status == Categories.Correct),
            want.Count,
            marks,
            extra,
            Math.Max(0, replays),
            hintUsed);
    }

    /// <summary>Two words that are the same word heard or spelt a little wrong: an ending, or at most two letters apart.</summary>
    private static bool LookAlike(string expected, string typed) =>
        OnlyEndingDiffers(expected, typed) || (typed.Length >= 3 && Misspelt(expected, typed));

    /// <summary>A word of four letters or more typed at most two letters off.</summary>
    private static bool Misspelt(string expected, string typed) =>
        expected.Length >= 4 && ListeningTextAnswers.EditDistance(expected, typed) <= 2;

    /// <summary>
    /// The category of a word of the sentence that was not typed right: <paramref name="typed"/> is what was typed in its
    /// place, null when nothing was. A number first (its sound is the point), then an ending, a grammar word, a near
    /// spelling, and otherwise a missed or a different word.
    /// </summary>
    public static string Classify(string expected, string? typed)
    {
        if (ListeningTextAnswers.IsNumber(expected)) return Categories.Number;
        if (typed is not null && OnlyEndingDiffers(expected, typed)) return Categories.Ending;
        if (FunctionWords.Contains(expected)) return Categories.FunctionWord;
        if (typed is null) return Categories.Missed;
        return Misspelt(expected, typed) ? Categories.Spelling : Categories.WrongWord;
    }

    /// <summary>"answers"/"answer", "watched"/"watch", "closed"/"close", "boxes"/"box": the same word, its ending not heard.</summary>
    private static bool OnlyEndingDiffers(string a, string b)
    {
        var (shorter, longer) = a.Length < b.Length ? (a, b) : (b, a);
        if (shorter.Length < 2 || !longer.StartsWith(shorter, StringComparison.Ordinal)) return false;
        return longer[shorter.Length..] is "s" or "es" or "d" or "ed";
    }

    /// <summary>
    /// How many mistakes of each category the sentences have, most first, with a few examples each ("answers → answer",
    /// "the → —" for a word left out). Extra words are counted as their own category.
    /// </summary>
    public static IReadOnlyList<ListeningDictationMistakeCountDto> Summarize(
        IEnumerable<ListeningDictationSentenceResultDto> sentences)
    {
        const int examples = 3;
        var list = sentences.ToList();
        var mistakes = list
            .SelectMany(s => s.Words)
            .Where(w => w.Status != Categories.Correct)
            .Select(w => (w.Status, Example: $"{w.Word} → {w.Typed ?? "—"}"))
            .Concat(list.SelectMany(s => s.Extra).Select(e => (Status: Categories.Extra, Example: $"+ {e}")));
        return mistakes
            .GroupBy(m => m.Status)
            .Select(g => new ListeningDictationMistakeCountDto(
                g.Key, g.Count(), g.Select(m => m.Example).Distinct().Take(examples).ToList()))
            .OrderByDescending(m => m.Count)
            .ThenBy(m => m.Category, StringComparer.Ordinal)
            .ToList();
    }
}
