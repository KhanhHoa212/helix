namespace Helix.Application.Features.LearningCompanion;

public enum MasteryStatus
{
    /// <summary>Nothing scored yet for this skill.</summary>
    NoData,

    /// <summary>Some evidence, too little to say anything.</summary>
    Emerging,

    /// <summary>Enough evidence, and the student is not there yet (or the evidence is still thin).</summary>
    Developing,

    /// <summary>High score on enough recent evidence.</summary>
    Solid,
}

/// <summary>A level that was measured, with the source and the day, so it is never shown without them.</summary>
/// <param name="HeldBand">Set while the newest measurement is lower than <paramref name="Band"/> and waits for a second one before the level
/// comes down (see <c>CurrentLevelRule</c>). Null in every other case.</param>
public sealed record MeasuredLevel(string Band, string Source, DateTimeOffset At, string? HeldBand = null);

/// <param name="Score">Weighted average of the scored evidence after ageing, 0 to 1. Null when nothing was scored.</param>
/// <param name="Confidence">0 to 1: grows with the total (aged) weight behind the score.</param>
/// <param name="EvidenceCount">Every row for the skill, including engagement rows that carry no score, except the rows that only detail
/// another one (<see cref="LearningEvidence.IsTopicDetail"/>): a review that touched three topics is one piece of evidence.</param>
/// <param name="Measured">The level the Final rows support for this skill: the newest, except that a lower newest one is held until a second
/// confirms it. Never inferred from Provisional rows.</param>
public sealed record SkillMastery(
    string Skill,
    MasteryStatus Status,
    decimal? Score,
    decimal Confidence,
    int EvidenceCount,
    DateTimeOffset? LastEvidenceAt,
    MeasuredLevel? Measured);

public sealed record CompanionState(IReadOnlyList<SkillMastery> Skills, string? WeakestSkill, string? StrongestSkill)
{
    /// <summary>The state of a student with no evidence at all: every skill unknown.</summary>
    public static CompanionState Empty { get; } = new(
        CompanionSkills.All.Select(s => new SkillMastery(s, MasteryStatus.NoData, null, 0m, 0, null, null)).ToList(), null, null);

    public SkillMastery Of(string skill) => Skills.First(s => s.Skill == skill);

    /// <summary>
    /// The level the AI should work at for a skill: the measured one, or null for "unknown": the prompt then says to start
    /// easy and calibrate, instead of assuming a level nobody measured.
    /// </summary>
    public string? AiLevelOf(string skill) => Of(skill).Measured?.Band;
}

/// <summary>
/// Turns the evidence ledger into a state per skill. A pure function: the same rows and the same moment always give the
/// same state, and there is no total level, because a mentor grade, a placement and a speaking session do not measure the
/// same thing. Only each record's current row counts (<see cref="Current"/>).
/// </summary>
public static class SkillMasteryProjector
{
    public static CompanionState Project(IEnumerable<LearningEvidence> evidence, DateTimeOffset now, CompanionEvidencePolicy? policy = null)
    {
        var rules = policy ?? CompanionEvidencePolicy.Default;
        var bySkill = Current(evidence)
            .GroupBy(e => e.Skill)
            .ToDictionary(g => g.Key, g => g.ToList());
        var skills = CompanionSkills.All
            .Select(skill => ProjectSkill(skill, bySkill.GetValueOrDefault(skill) ?? [], now, rules))
            .ToList();
        var (weakest, strongest) = Rank(skills, rules);
        return new CompanionState(skills, weakest, strongest);
    }

    /// <summary>
    /// The ledger only grows, so a record measured again (a mentor regrading a submission, a corrected result) adds a new row for it. Only the
    /// newest row of each record and skill (<c>Source</c>, <c>SourceRef</c>, <c>Skill</c>) is its current measurement; the older ones stay in the
    /// ledger as history. Of rows dated alike, the one listed last (recorded last) wins. The rows keep their order; rows for an unknown skill are
    /// left out.
    /// </summary>
    internal static IEnumerable<LearningEvidence> Current(IEnumerable<LearningEvidence> evidence) =>
        evidence
            .Where(e => CompanionSkills.All.Contains(e.Skill))
            .Select((row, order) => (Row: row, Order: order))
            .GroupBy(x => (x.Row.Source, x.Row.SourceRef, x.Row.Skill))
            .Select(record => record.OrderBy(x => x.Row.OccurredAt).ThenBy(x => x.Order).Last())
            .OrderBy(x => x.Order)
            .Select(x => x.Row);

    private static SkillMastery ProjectSkill(string skill, List<LearningEvidence> rows, DateTimeOffset now, CompanionEvidencePolicy rules)
    {
        decimal weightSum = 0, weightedScore = 0;
        foreach (var row in rows)
        {
            if (row.ScoreRatio is not { } ratio || row.Weight <= 0) continue;
            var aged = row.Weight * Decay(row.OccurredAt, now, rules.HalfLifeDays);
            weightSum += aged;
            weightedScore += aged * Math.Clamp(ratio, 0m, 1m);
        }

        decimal? score = weightSum > 0 ? Round(weightedScore / weightSum) : null;
        var confidence = weightSum > 0 ? Round(Math.Min(1m, weightSum / rules.ConfidenceFullWeight)) : 0m;
        var status = score is null ? MasteryStatus.NoData
            : confidence < rules.EmergingConfidence ? MasteryStatus.Emerging
            : score >= rules.SolidScore && confidence >= rules.SolidConfidence ? MasteryStatus.Solid
            : MasteryStatus.Developing;

        // The same rule as the student's overall level: rise at once, fall only on a second lower measurement. The ledger does not say
        // which algorithm made a row, so every row counts alike.
        var levelRows = rows
            .Where(r => r.Finality == EvidenceFinality.Final && !string.IsNullOrWhiteSpace(r.CefrBand))
            .OrderBy(r => r.OccurredAt)
            .ThenBy(r => r.SourceRef, StringComparer.Ordinal)
            .ThenByDescending(r => r.Source, StringComparer.Ordinal)
            .ToList();
        var level = Features.AdaptivePlacement.CurrentLevelRule.Resolve(
            levelRows.Select((r, index) => new Features.AdaptivePlacement.LevelResult(index, r.OccurredAt, r.CefrBand!.Trim(), true)));
        MeasuredLevel? measured = null;
        if (level.ConfirmedAttemptId is { } confirmedIndex)
        {
            var confirmed = levelRows[(int)confirmedIndex];
            measured = new MeasuredLevel(confirmed.CefrBand!.Trim(), confirmed.Source, confirmed.OccurredAt, level.Holding ? level.HeldLevel : null);
        }

        return new SkillMastery(skill, status, score, confidence, rows.Count(r => !r.IsTopicDetail),
            rows.Count == 0 ? null : rows.Max(r => r.OccurredAt), measured);
    }

    /// <summary>
    /// Half the weight is gone after the half-life. Evidence dated after "now" (a clock a little ahead) counts in full
    /// rather than more than full.
    /// </summary>
    private static decimal Decay(DateTimeOffset occurredAt, DateTimeOffset now, double halfLifeDays)
    {
        var ageDays = (now - occurredAt).TotalDays;
        if (ageDays <= 0 || halfLifeDays <= 0) return 1m;
        return (decimal)Math.Pow(0.5, ageDays / halfLifeDays);
    }

    /// <summary>
    /// The weakest and strongest skill, among skills with enough confidence only. With a single such skill it is the
    /// weakest when it is not yet solid and the strongest when it is; with several equal scores neither is named.
    /// </summary>
    private static (string? Weakest, string? Strongest) Rank(List<SkillMastery> skills, CompanionEvidencePolicy rules)
    {
        var candidates = skills.Where(s => s.Score is not null && s.Confidence >= rules.RankingConfidence).ToList();
        if (candidates.Count == 0) return (null, null);
        if (candidates.Count == 1)
            return candidates[0].Score < rules.SolidScore ? (candidates[0].Skill, null) : (null, candidates[0].Skill);
        var weakest = candidates.MinBy(s => s.Score)!;
        var strongest = candidates.MaxBy(s => s.Score)!;
        return weakest.Score == strongest.Score ? (null, null) : (weakest.Skill, strongest.Skill);
    }

    private static decimal Round(decimal value) => Math.Round(value, 4, MidpointRounding.AwayFromZero);
}
