namespace Helix.Application.Features.SelfStudy;

/// <summary>A question the bank can give.</summary>
public sealed record BankQuestion(long VersionId, long FamilyId, string? Cefr, string? LabelKey, string? Label);

/// <summary>A reading passage with all its questions. They are only ever given together.</summary>
public sealed record BankPassage(long SetId, long StimulusVersionId, IReadOnlyList<BankQuestion> Questions)
{
    public string? Level => SelfStudyLevels.OfPassage(Questions.Select(q => q.Cefr));
}

public sealed record PickedQuestion(BankQuestion Question, bool IsReview);

public sealed record PickedPassage(BankPassage Passage, bool IsReview);

/// <summary>
/// Chooses what a session is made of. Pure: the same bank, history, level and seed always give the same questions. "Seen" means
/// the student has already been given a question of the same family.
/// <para>The order: unseen at the level on a weak point, unseen at the level, unseen one level lower, then review of what was
/// seen longest ago (at the level first). Only when that gives nothing at all is the level above used, so a student never reads
/// "no exercises" while the bank holds something close.</para>
/// </summary>
public static class SelfStudySelector
{
    /// <param name="lastSeen">Family id to the last time the student was given it.</param>
    public static IReadOnlyList<PickedQuestion> Questions(IReadOnlyList<BankQuestion> bank,
        IReadOnlyDictionary<long, DateTimeOffset> lastSeen, string level, IReadOnlySet<string> weakLabelKeys, long seed, int count)
    {
        var picked = new List<PickedQuestion>();
        var families = new HashSet<long>();

        void Take(IEnumerable<BankQuestion> from, bool review)
        {
            foreach (var question in from)
            {
                if (picked.Count >= count) return;
                if (families.Add(question.FamilyId)) picked.Add(new(question, review));
            }
        }

        // Each question once, even if two sets hold it.
        var distinct = bank.DistinctBy(q => q.VersionId).ToList();
        var unseen = distinct.Where(q => !lastSeen.ContainsKey(q.FamilyId)).OrderBy(q => Mix(seed, q.VersionId)).ToList();
        var lower = SelfStudyLevels.Lower(level);

        Take(unseen.Where(q => q.Cefr == level && q.LabelKey is not null && weakLabelKeys.Contains(q.LabelKey)), false);
        Take(unseen.Where(q => q.Cefr == level), false);
        if (lower is not null) Take(unseen.Where(q => q.Cefr == lower), false);
        Take(distinct.Where(q => lastSeen.ContainsKey(q.FamilyId))
            .OrderBy(q => LevelPreference(q.Cefr, level, lower))
            .ThenBy(q => lastSeen[q.FamilyId])
            .ThenBy(q => Mix(seed, q.VersionId)), true);

        if (picked.Count == 0 && SelfStudyLevels.Higher(level) is { } higher)
            Take(unseen.Where(q => q.Cefr == higher), false);

        return picked;
    }

    /// <summary>One passage, by the same order. A passage is seen when any of its questions was.</summary>
    public static PickedPassage? Passage(IReadOnlyList<BankPassage> bank, IReadOnlyDictionary<long, DateTimeOffset> lastSeen,
        string level, IReadOnlySet<string> weakLabelKeys, long seed)
    {
        var passages = bank.Where(p => p.Questions.Count > 0).ToList();
        DateTimeOffset? SeenAt(BankPassage passage) =>
            passage.Questions.Where(q => lastSeen.ContainsKey(q.FamilyId)).Select(q => (DateTimeOffset?)lastSeen[q.FamilyId]).Max();

        var unseen = passages.Where(p => SeenAt(p) is null).OrderBy(p => Mix(seed, p.SetId)).ToList();
        var lower = SelfStudyLevels.Lower(level);

        var fresh =
            unseen.FirstOrDefault(p => p.Level == level && p.Questions.Any(q => q.LabelKey is not null && weakLabelKeys.Contains(q.LabelKey)))
            ?? unseen.FirstOrDefault(p => p.Level == level)
            ?? unseen.FirstOrDefault(p => lower is not null && p.Level == lower);
        if (fresh is not null) return new(fresh, false);

        var review = passages.Where(p => SeenAt(p) is not null)
            .OrderBy(p => LevelPreference(p.Level, level, lower))
            .ThenBy(p => SeenAt(p))
            .ThenBy(p => Mix(seed, p.SetId))
            .FirstOrDefault();
        if (review is not null) return new(review, true);

        var above = SelfStudyLevels.Higher(level) is { } higher ? unseen.FirstOrDefault(p => p.Level == higher) : null;
        return above is null ? null : new(above, false);
    }

    private static int LevelPreference(string? cefr, string level, string? lower) =>
        cefr == level ? 0 : lower is not null && cefr == lower ? 1 : 2;

    /// <summary>A stable shuffle: different students and sessions get different orders, and a test can repeat one.</summary>
    private static ulong Mix(long seed, long id)
    {
        unchecked
        {
            var value = ((ulong)seed * 0x9E3779B97F4A7C15UL) ^ ((ulong)id * 0xC2B2AE3D27D4EB4FUL);
            value ^= value >> 31;
            value *= 0x7FB5D329728EA185UL;
            return value ^ (value >> 27);
        }
    }
}
