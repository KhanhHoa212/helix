using Helix.Application.Features.AiPractice.DTOs;

namespace Helix.Application.Features.AiPractice.Common;

/// <summary>
/// Spaced-practice state of a recorded mistake: two correct results in a row = Mastered,
/// a wrong result sends it back to Reviewing. Shared by quiz workouts and spoken "Fix it" drills.
/// </summary>
public static class MistakeMastery
{
    public const int CorrectInARowToMaster = 2;

    /// <summary>Applies one practice result. Returns true when this result newly masters the mistake.</summary>
    public static bool Apply(AiRecordedMistakeItem mistake, bool isCorrect, DateTimeOffset now)
    {
        var wasMastered = string.Equals(mistake.MasteryStatus, "Mastered", StringComparison.OrdinalIgnoreCase);

        mistake.PracticeCount++;
        mistake.LastPracticedAt = now;

        if (isCorrect)
        {
            mistake.CorrectCount++;
            mistake.ConsecutiveCorrectCount++;
            mistake.MasteryStatus = mistake.ConsecutiveCorrectCount >= CorrectInARowToMaster ? "Mastered" : "Reviewing";
        }
        else
        {
            mistake.ConsecutiveCorrectCount = 0;
            mistake.MasteryStatus = "Reviewing";
        }

        return !wasMastered && mistake.MasteryStatus == "Mastered";
    }

    public static bool IsMastered(AiRecordedMistakeItem mistake) =>
        string.Equals(mistake.MasteryStatus, "Mastered", StringComparison.OrdinalIgnoreCase);

    public static bool IsSound(AiRecordedMistakeItem mistake) =>
        string.Equals(mistake.MistakeType, "Pronunciation", StringComparison.OrdinalIgnoreCase);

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
