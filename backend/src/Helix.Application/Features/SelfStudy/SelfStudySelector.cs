namespace Helix.Application.Features.SelfStudy;

/// <summary>A question the bank can give.</summary>
/// <param name="IsDraft">An AI draft that passed the gate and nobody has reviewed: given only when nothing approved is left.</param>
public sealed record BankQuestion(long VersionId, long FamilyId, string? Cefr, string? LabelKey, string? Label, bool IsDraft = false);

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
/// <para>A Grammar or Vocabulary session is new questions at the student's level: a share of AI questions (weak points first),
/// then approved ones (weak points first), then more AI questions when the approved ones ran out. A little review of questions the
/// student last answered wrong may join, never more than <see cref="SelfStudyPolicy.ReviewShare"/>. Only when the level has
/// nothing new left do other questions fill the session: new ones a level below, then a few new ones a level above
/// (<see cref="SelfStudyPolicy.HarderShare"/>), then older review, then more from the level above, so a student never reads
/// "no exercises" while the bank holds something close. A session left with nothing new at all is cut to
/// <see cref="SelfStudyPolicy.ReviewOnlyQuestions"/> questions.</para>
/// <para>AI drafts are never reviewed again: a review is about what a coordinator approved.</para>
/// </summary>
public static class SelfStudySelector
{
    /// <summary>How many question families at the level the student has not been given yet, approved and drafts together.</summary>
    public static int UnseenAtLevel(IEnumerable<BankQuestion> bank, IReadOnlyDictionary<long, DateTimeOffset> lastSeen, string level) =>
        bank.Where(q => q.Cefr == level && !lastSeen.ContainsKey(q.FamilyId)).Select(q => q.FamilyId).Distinct().Count();

    /// <summary>How many AI drafts at the level the student has not been given yet.</summary>
    public static int UnseenDraftsAtLevel(IEnumerable<BankQuestion> bank, IReadOnlyDictionary<long, DateTimeOffset> lastSeen,
        string level) =>
        bank.Where(q => q.IsDraft && q.Cefr == level && !lastSeen.ContainsKey(q.FamilyId)).Select(q => q.FamilyId).Distinct().Count();

    /// <param name="lastSeen">Family id to the last time the student was given it.</param>
    /// <param name="lastWrong">Families whose latest answer was wrong: the only ones reviewed while there is something new.</param>
    public static IReadOnlyList<PickedQuestion> Questions(IReadOnlyList<BankQuestion> bank,
        IReadOnlyDictionary<long, DateTimeOffset> lastSeen, string level, IReadOnlySet<string> weakLabelKeys, long seed, int count,
        IReadOnlySet<long>? lastWrong = null, SelfStudyPolicy? policy = null)
    {
        var rules = policy ?? SelfStudyPolicy.Default;
        var wrong = lastWrong ?? new HashSet<long>();
        var picked = new List<PickedQuestion>();
        var families = new HashSet<long>();

        // Takes in order until the session holds `upTo` questions.
        void Take(IEnumerable<BankQuestion> from, bool review, int upTo)
        {
            foreach (var question in from)
            {
                if (picked.Count >= Math.Min(upTo, count)) return;
                if (families.Add(question.FamilyId)) picked.Add(new(question, review));
            }
        }

        // Each question once, even if two sets hold it.
        var distinct = bank.DistinctBy(q => q.VersionId).ToList();
        var unseen = distinct.Where(q => !lastSeen.ContainsKey(q.FamilyId)).OrderBy(q => Mix(seed, q.VersionId)).ToList();
        var lower = SelfStudyLevels.Lower(level);
        bool Weak(BankQuestion q) => q.LabelKey is not null && weakLabelKeys.Contains(q.LabelKey);
        IEnumerable<BankQuestion> WeakFirst(IEnumerable<BankQuestion> questions) => questions.OrderBy(q => Weak(q) ? 0 : 1);
        var approvedHere = WeakFirst(unseen.Where(q => !q.IsDraft && q.Cefr == level)).ToList();
        var draftsHere = WeakFirst(unseen.Where(q => q.IsDraft && q.Cefr == level)).ToList();
        var seenApproved = distinct.Where(q => !q.IsDraft && lastSeen.ContainsKey(q.FamilyId))
            .OrderBy(q => LevelPreference(q.Cefr, level, lower))
            .ThenBy(q => lastSeen[q.FamilyId])
            .ThenBy(q => Mix(seed, q.VersionId))
            .ToList();
        var wrongHere = seenApproved.Where(q => wrong.Contains(q.FamilyId) && LevelPreference(q.Cefr, level, lower) < 2).ToList();

        var review = Math.Min(rules.ReviewSlots(count), wrongHere.Count);
        var fresh = count - review;
        Take(draftsHere, false, Math.Min(rules.AiSlots(count), fresh));
        Take(approvedHere, false, fresh);
        Take(draftsHere, false, fresh);
        Take(wrongHere, true, picked.Count + review);
        if (lower is not null)
        {
            Take(WeakFirst(unseen.Where(q => !q.IsDraft && q.Cefr == lower)), false, count);
            Take(WeakFirst(unseen.Where(q => q.IsDraft && q.Cefr == lower)), false, count);
        }
        // Nothing new is left at the level or below: a few new questions one level up come before older review, and fill the rest
        // only when there is no review left either.
        var harder = SelfStudyLevels.Higher(level) is { } higher
            ? WeakFirst(unseen.Where(q => q.Cefr == higher).OrderBy(q => q.IsDraft ? 1 : 0)).ToList()
            : [];
        Take(harder, false, picked.Count + rules.HarderSlots(count));
        Take(seenApproved, true, count);
        Take(harder, false, count);
        if (picked.Count > rules.ReviewOnlyQuestions && picked.All(p => p.IsReview))
            picked = picked.Take(rules.ReviewOnlyQuestions).ToList();

        // New questions before review; among them weak points (or the knowledge point asked for) first, then the level before easier
        // ones, with AI and approved questions mixed so the AI ones do not all come first. The same seed gives the same order.
        return picked.OrderBy(p => p.IsReview ? 1 : 0)
            .ThenBy(p => Weak(p.Question) && p.Question.Cefr == level ? 0 : 1)
            .ThenBy(p => LevelPreference(p.Question.Cefr, level, lower))
            .ThenBy(p => Mix(seed + 1, p.Question.VersionId)).ToList();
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
