using System.Text.Json;
using Helix.Application.Features.LearningCompanion;

namespace Helix.Application.Features.AdaptivePlacement;

/// <summary>
/// Turns a saved placement result into the rows it adds to the learning evidence ledger. Pure: no database, no clock. Only skills
/// the student answered something in get a row, and a cancelled test never reaches this (it has no result).
/// </summary>
internal static class PlacementEvidenceMapper
{
    /// <summary>One row per skill and attempt: recording the same result twice writes it once.</summary>
    internal static string KeyFor(long attemptId, string skill) => $"placement:{attemptId}:{skill}";

    internal static IReadOnlyList<LearningEvidenceDraft> Map(AdaptivePlacementResult result, PlacementPolicyInput policy, long studentId)
    {
        var drafts = new List<LearningEvidenceDraft>();
        foreach (var skill in result.Skills)
            if (CompanionSkills.All.Contains(skill.SkillCode) && skill.Count > 0)
                drafts.Add(For(result, policy, studentId, skill));
        return drafts;
    }

    private static LearningEvidenceDraft For(AdaptivePlacementResult result, PlacementPolicyInput policy, long studentId, PlacementSkillEvidence skill)
    {
        LearningEvidenceDraft Draft(EvidenceFinality finality, decimal? score, string? band = null, bool recheck = false) => new(
            studentId, EvidenceSources.Placement, result.AttemptId.ToString(System.Globalization.CultureInfo.InvariantCulture), skill.SkillCode,
            finality, score, result.CompletedAt, KeyFor(result.AttemptId, skill.SkillCode),
            CefrBand: band, NeedsRecheck: recheck, DetailJson: Detail(result, skill));

        // Answered, but too little in this skill to say anything: it only shows the student took part.
        if (skill.Count < policy.MinimumItemsPerSkill) return Draft(EvidenceFinality.Engagement, null);

        // A level held up: the one measurement a placement can make. The score is how well the student did at that level.
        if (skill.SupportedQuestionLevel is { } level &&
            skill.Bands.FirstOrDefault(b => b.Level == level) is { } supported && Ratio(supported.Earned, supported.Maximum) is { } atLevel)
            return Draft(EvidenceFinality.Final, atLevel, level);

        // Answered enough, no level held up (for example every answer wrong). That must not be lost: it says where the student
        // is weak, so it counts as an estimate with a score, flags the skill for another measurement, and sets no level.
        var tested = skill.Bands
            .Where(b => b.Count >= policy.MinimumItemsPerBand && b.Maximum > 0)
            .OrderBy(b => AdaptivePlacementPolicy.Rank(b.Level))
            .FirstOrDefault();
        var score = tested is not null ? Ratio(tested.Earned, tested.Maximum) : Ratio(skill.Earned, skill.Maximum);
        return score is null
            ? Draft(EvidenceFinality.Engagement, null)
            : Draft(EvidenceFinality.Provisional, score, recheck: true);
    }

    private static decimal? Ratio(decimal earned, decimal maximum) => maximum > 0 ? Math.Clamp(earned / maximum, 0m, 1m) : null;

    /// <summary>Counts only: what was answered and the levels it was tested at. Never a question, an answer or a prompt.</summary>
    private static string Detail(AdaptivePlacementResult result, PlacementSkillEvidence skill)
    {
        var detail = new Dictionary<string, object?>
        {
            ["answered"] = skill.Count,
            ["earned"] = skill.Earned,
            ["maximum"] = skill.Maximum,
            ["completionReason"] = result.CompletionReason,
            ["bands"] = skill.Bands.Select(b => new { level = b.Level, count = b.Count, earned = b.Earned, maximum = b.Maximum }).ToArray(),
        };
        return JsonSerializer.Serialize(detail);
    }
}
