using Helix.Application.Features.AiPractice.DTOs;
using Helix.Application.Features.LearningCompanion;

namespace Helix.Application.Features.AiPractice.Common;

/// <summary>Which skill an AI practice set is about when the student has not chosen one.</summary>
public static class PracticeSkills
{
    /// <summary>What the set is about when nothing says which skill is weakest: the combined area, as before.</summary>
    public const string Combined = "Grammar & Vocabulary";

    /// <summary>
    /// The skills a multiple-choice text practice can really exercise. The ledger also ranks Speaking, Listening and the rest, but a text
    /// quiz cannot practise them, so the weakest of those must not become the automatic target.
    /// </summary>
    public static readonly IReadOnlyList<string> Practicable =
        [CompanionSkills.Grammar, CompanionSkills.Vocabulary, CompanionSkills.Reading];

    /// <summary>
    /// The skill to practise when the student did not pick one. With a skill state: the practicable skill with the lowest score, among
    /// those known well enough to rank (the same confidence the weakest-skill ranking itself uses), and a tie goes to the skill that
    /// comes first in <see cref="CompanionSkills.All"/>. Nothing qualifies: the combined area. Without a skill state: the weakest skill
    /// of the older context, or the combined area, exactly as before.
    /// </summary>
    public static string DefaultTarget(StudentAiContextSummaryDto context, CompanionEvidencePolicy? policy = null)
    {
        if (context.SkillLevels is null) return context.WeakestSkill?.Name ?? Combined;

        var ranking = (policy ?? CompanionEvidencePolicy.Default).RankingConfidence;
        return context.SkillLevels
            .Where(level => level.Score is not null && level.Confidence >= ranking &&
                            Practicable.Contains(level.Skill, StringComparer.OrdinalIgnoreCase))
            .OrderBy(level => level.Score)
            .ThenBy(level => IndexOf(level.Skill))
            .Select(level => level.Skill)
            .FirstOrDefault() ?? Combined;
    }

    private static int IndexOf(string skill)
    {
        for (var i = 0; i < CompanionSkills.All.Count; i++)
            if (string.Equals(CompanionSkills.All[i], skill, StringComparison.OrdinalIgnoreCase)) return i;
        return int.MaxValue;
    }
}
