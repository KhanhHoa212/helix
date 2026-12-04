using System.Text.RegularExpressions;

namespace Helix.Application.Features.SelfStudy;

/// <summary>
/// Keeps two nearly identical questions out of one session. The bank (and AI drafts) can hold different questions that read
/// almost the same, such as "My father is a doctor. ___ works in a hospital." and "... works at the hospital."; to a student
/// that is the same question twice. Compared on words, never sent anywhere: the prompts must read nearly the same, and the
/// questions must also ask for the same thing (the same right answer, or mostly the same options). So "The opposite of 'cheap'
/// is ___." and "The opposite of 'early' is ___." stay two questions, and so do two "Choose the correct sentence." items.
/// </summary>
public static partial class SelfStudyNearDuplicates
{
    /// <summary>At least this share of the prompt words in common is nearly the same question.</summary>
    public const double SameShare = 0.6;

    /// <summary>With the same right answer, this share of the prompt words in common is enough.</summary>
    public const double SameAnswerShare = 0.45;

    /// <summary>Without the same right answer, at least this share of the option words in common.</summary>
    public const double SameOptionsShare = 0.5;

    /// <summary>Whether two questions would read as the same one.</summary>
    public static bool Near(QuestionSnapshot a, QuestionSnapshot b) =>
        Near(a.Prompt, a.Options.Select(o => o.Content), Answer(a), b.Prompt, b.Options.Select(o => o.Content), Answer(b));

    /// <summary>The same, from the parts: prompt, option texts and right answer (empty when unknown).</summary>
    public static bool Near(string promptA, IEnumerable<string> optionsA, string answerA, string promptB, IEnumerable<string> optionsB,
        string answerB)
    {
        var prompt = Share(Words(promptA), Words(promptB));
        if (prompt < SameAnswerShare) return false;
        var sameAnswer = answerA.Length > 0 && answerA == answerB;
        var readsTheSame = prompt >= SameShare || sameAnswer;
        return readsTheSame && (sameAnswer || Share(Words(string.Join(' ', optionsA)), Words(string.Join(' ', optionsB))) >= SameOptionsShare);
    }

    /// <summary>The right answer as <see cref="Near(string, IEnumerable{string}, string, string, IEnumerable{string}, string)"/> compares it.</summary>
    public static string Answer(IEnumerable<string> rightOptions) =>
        string.Join('|', rightOptions.Select(o => o.Trim().ToLowerInvariant()).Order(StringComparer.Ordinal));

    /// <summary>
    /// The picked questions in their order, each one nearly the same as an earlier one replaced by the first backup that is
    /// like none of those kept. Without such a backup the question stays, so the session keeps the size the student chose.
    /// </summary>
    /// <param name="backups">More questions in the selector's order, the picked ones among them or not.</param>
    /// <param name="snapshots">The text of every picked question and backup, by version id.</param>
    public static List<PickedQuestion> Spread(IReadOnlyList<PickedQuestion> picked, IReadOnlyList<PickedQuestion> backups,
        IReadOnlyDictionary<long, QuestionSnapshot> snapshots)
    {
        var families = picked.Select(p => p.Question.FamilyId).ToHashSet();
        var spare = new Queue<PickedQuestion>(backups.Where(b => !families.Contains(b.Question.FamilyId))
            .DistinctBy(b => b.Question.FamilyId));
        var kept = new List<PickedQuestion>(picked.Count);
        bool NearKept(PickedQuestion candidate) =>
            snapshots.TryGetValue(candidate.Question.VersionId, out var text) &&
            kept.Any(k => snapshots.TryGetValue(k.Question.VersionId, out var other) && Near(text, other));

        foreach (var question in picked)
        {
            if (!NearKept(question))
            {
                kept.Add(question);
                continue;
            }
            PickedQuestion? replacement = null;
            var tries = spare.Count;
            while (tries-- > 0 && replacement is null)
            {
                var next = spare.Dequeue();
                if (!NearKept(next)) replacement = next;
                else spare.Enqueue(next); // may still fit a later place
            }
            kept.Add(replacement ?? question);
        }
        return kept;
    }

    private static HashSet<string> Words(string text) =>
        WordPattern().Matches(text.ToLowerInvariant()).Select(m => m.Value).ToHashSet(StringComparer.Ordinal);

    private static string Answer(QuestionSnapshot question) =>
        Answer(question.Options.Where(o => question.CorrectKeys.Contains(o.Key)).Select(o => o.Content));

    private static double Share(IReadOnlySet<string> a, IReadOnlySet<string> b) =>
        a.Count == 0 || b.Count == 0 ? 0 : (double)a.Intersect(b).Count() / a.Union(b).Count();

    [GeneratedRegex(@"[\p{L}\p{N}]+")]
    private static partial Regex WordPattern();
}
