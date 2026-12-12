using System.Text.Json;
using Helix.Application.Features.AiPractice.DTOs;
using Helix.Application.Features.LearningCompanion;

namespace Helix.Application.Features.AiPractice.Common;

/// <summary>
/// Spaced-practice state of a recorded mistake: correct results on two different days in a row =
/// Mastered, a wrong result sends it back to Reviewing. Shared by quiz workouts and spoken "Fix it"
/// sound drills.
/// </summary>
public static class MistakeMastery
{
    public const int CorrectInARowToMaster = 2;

    /// <summary>Study days follow Vietnam time (UTC+7), so "tomorrow" starts at local midnight.</summary>
    private static readonly TimeSpan StudyDayOffset = TimeSpan.FromHours(7);

    private static DateOnly StudyDay(DateTimeOffset at) => DateOnly.FromDateTime(at.ToOffset(StudyDayOffset).DateTime);

    /// <summary>Applies one practice result. Returns true when this result newly masters the mistake.</summary>
    public static bool Apply(AiRecordedMistakeItem mistake, bool isCorrect, DateTimeOffset now)
    {
        var wasMastered = string.Equals(mistake.MasteryStatus, "Mastered", StringComparison.OrdinalIgnoreCase);

        mistake.PracticeCount++;
        mistake.LastPracticedAt = now;

        if (isCorrect)
        {
            mistake.CorrectCount++;
            // Two drills a minute apart prove short-term memory only: a second correct result on the
            // same day keeps the streak where it is.
            var correctEarlierToday = mistake.ConsecutiveCorrectCount > 0
                && mistake.LastCorrectAt is { } last
                && StudyDay(last) == StudyDay(now);
            if (!correctEarlierToday)
                mistake.ConsecutiveCorrectCount++;
            mistake.LastCorrectAt = now;
            mistake.MasteryStatus = mistake.ConsecutiveCorrectCount >= CorrectInARowToMaster ? "Mastered" : "Reviewing";
        }
        else
        {
            mistake.ConsecutiveCorrectCount = 0;
            mistake.MasteryStatus = "Reviewing";
        }

        return !wasMastered && mistake.MasteryStatus == "Mastered";
    }

    /// <summary>
    /// A practice that cannot prove the mistake is fixed (a spoken grammar drill: the acoustic check
    /// does not hear a missing -s, -ed or "a"): counted as practice, mastery unchanged.
    /// </summary>
    public static void RecordPractice(AiRecordedMistakeItem mistake, DateTimeOffset now)
    {
        mistake.PracticeCount++;
        mistake.LastPracticedAt = now;
    }

    /// <summary>Most weakness lines sent to Gemini as "recurring mistakes" (and read by the proficiency summary).</summary>
    public const int MaxActiveWeaknesses = 12;

    /// <summary>
    /// The weakness line of a mistake: "rule_tag: explanation". A weak sound's line starts with its tag, "pronunciation:"
    /// (<see cref="IsSoundWeakness"/>).
    /// </summary>
    public static string WeaknessText(AiRecordedMistakeItem mistake) =>
        string.IsNullOrWhiteSpace(mistake.GrammarRuleTag)
            ? mistake.Explanation
            : $"{mistake.GrammarRuleTag}: {mistake.Explanation}";

    /// <summary>When the mistake was last made. A mistake recorded before topics has only <see cref="AiRecordedMistakeItem.CreatedAt"/>.</summary>
    public static DateTimeOffset LastSeen(AiRecordedMistakeItem mistake) => mistake.LastSeenAt ?? mistake.CreatedAt;

    /// <summary>
    /// How much an open mistake asks for practice now (plan 3.6): the times it was made, halved for every
    /// <see cref="CompanionEvidencePolicy.HalfLifeDays"/> days since the last time, the ledger's half-life.
    /// </summary>
    public static double Priority(AiRecordedMistakeItem mistake, DateTimeOffset now)
    {
        var days = Math.Max(0, (now - LastSeen(mistake)).TotalDays);
        return Math.Max(1, mistake.OccurrenceCount) * Math.Pow(0.5, days / CompanionEvidencePolicy.Default.HalfLifeDays);
    }

    /// <summary>
    /// The weakness lines of the open (not mastered) mistakes, highest <see cref="Priority"/> first, at most
    /// <see cref="MaxActiveWeaknesses"/>. Worked out from the mistakes each time (plan, slice 2.3): nothing stores them, so a mastered
    /// mistake leaves the list by itself.
    /// </summary>
    public static List<string> ActiveWeaknesses(IEnumerable<AiRecordedMistakeItem?> mistakes, DateTimeOffset now) =>
        mistakes.OfType<AiRecordedMistakeItem>()
            .Where(m => !IsMastered(m))
            .OrderByDescending(m => Priority(m, now))
            .ThenByDescending(LastSeen)
            .ThenBy(m => m.Id, StringComparer.Ordinal)
            .Select(WeaknessText)
            .Where(w => !string.IsNullOrWhiteSpace(w))
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .Take(MaxActiveWeaknesses)
            .ToList();

    public static bool IsMastered(AiRecordedMistakeItem mistake) =>
        string.Equals(mistake.MasteryStatus, "Mastered", StringComparison.OrdinalIgnoreCase);

    public static bool IsSound(AiRecordedMistakeItem mistake) =>
        string.Equals(mistake.MistakeType, "Pronunciation", StringComparison.OrdinalIgnoreCase);

    /// <summary>A written review can still work on it: not mastered yet, and not a sound (the spoken drill practises those).</summary>
    public static bool NeedsWrittenReview(AiRecordedMistakeItem mistake) => !IsMastered(mistake) && !IsSound(mistake);

    private static readonly JsonSerializerOptions MemoryJson = new() { PropertyNameCaseInsensitive = true };

    /// <summary>How many recorded mistakes a written review has to work on. Empty or unreadable memory counts as none.</summary>
    public static int WrittenReviewCount(string? learningMemoryJson)
    {
        if (string.IsNullOrWhiteSpace(learningMemoryJson)) return 0;
        try
        {
            return JsonSerializer.Deserialize<LearningMemoryPayload>(learningMemoryJson, MemoryJson)?
                .RecordedMistakes?.Count(m => m is not null && NeedsWrittenReview(m)) ?? 0;
        }
        catch (JsonException)
        {
            return 0;
        }
    }

    /// <summary>True for the weakness line of a weak sound: it starts with the tag <see cref="PronunciationSessionStats.RuleTag"/> writes.</summary>
    public static bool IsSoundWeakness(string weakness) =>
        weakness.StartsWith("pronunciation:", StringComparison.OrdinalIgnoreCase);

    /// <summary>
    /// What the learner says aloud to fix a mistake: the better wording for grammar / vocabulary;
    /// for a weak sound, the drill words of the minimal-pair bank (or, for a sound the bank does
    /// not cover, the learner's own example words stored in OriginalExcerpt, e.g. "think, three").
    /// </summary>
    public static string FixItTarget(AiRecordedMistakeItem mistake)
    {
        if (!IsSound(mistake))
            return mistake.CorrectedExcerpt.Trim();

        var entry = MinimalPairBank.Find(MinimalPairBank.PhoneFromTag(mistake.GrammarRuleTag));
        return entry is not null ? string.Join(", ", entry.PracticeWords) : mistake.OriginalExcerpt.Trim();
    }
}
