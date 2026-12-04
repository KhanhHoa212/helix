namespace Helix.Application.Features.LearningCompanion;

/// <summary>
/// Every number that decides how evidence becomes a skill state, in one place. The values are a rule-based starting point
/// that nobody has calibrated against real data yet; the screens that show them say so ("estimate"), and this is the
/// only place to change them.
/// </summary>
public sealed record CompanionEvidencePolicy
{
    public static CompanionEvidencePolicy Default { get; } = new();

    /// <summary>Evidence loses half its weight after this many days, so a skill follows what the student does now.</summary>
    public double HalfLifeDays { get; init; } = 21;

    /// <summary>Total (aged) weight at which a skill's confidence reaches 1: about three mentor grades.</summary>
    public decimal ConfidenceFullWeight { get; init; } = 3m;

    /// <summary>Below this confidence a skill is only "Emerging": there is too little to say anything about it.</summary>
    public decimal EmergingConfidence { get; init; } = 0.3m;

    /// <summary>Score and confidence a skill needs to be "Solid".</summary>
    public decimal SolidScore { get; init; } = 0.7m;
    public decimal SolidConfidence { get; init; } = 0.6m;

    /// <summary>A skill is only named the weakest or strongest once its confidence reaches this.</summary>
    public decimal RankingConfidence { get; init; } = 0.6m;

    private static readonly Dictionary<(string Source, EvidenceFinality Finality), decimal> Weights = new()
    {
        [(EvidenceSources.MentorGrade, EvidenceFinality.Final)] = 1.0m,
        [(EvidenceSources.Placement, EvidenceFinality.Final)] = 1.0m,
        // A placement that answered enough but showed no level: it says where the student is weak, but sets no level.
        [(EvidenceSources.Placement, EvidenceFinality.Provisional)] = 0.5m,
        [(EvidenceSources.SelfStudy, EvidenceFinality.Provisional)] = 0.4m,
        [(EvidenceSources.SpeakingSession, EvidenceFinality.Provisional)] = 0.6m,
        [(EvidenceSources.SpeakingAssessment, EvidenceFinality.Final)] = 1.0m,
        [(EvidenceSources.SpeakingMistake, EvidenceFinality.Provisional)] = 0.5m,
        [(EvidenceSources.ListeningQuiz, EvidenceFinality.Provisional)] = 0.4m,
        [(EvidenceSources.FixIt, EvidenceFinality.Provisional)] = 0.4m,
        [(EvidenceSources.Workout, EvidenceFinality.Provisional)] = 0.4m,
        [(EvidenceSources.SkillDrill, EvidenceFinality.Provisional)] = 0.4m,
        [(EvidenceSources.Vocabulary, EvidenceFinality.Provisional)] = 0.3m,
    };

    /// <summary>
    /// The weight a new evidence row gets, or null when the source may not claim that finality (a speaking session is
    /// never Final). Engagement always weighs 0: it shows the student studied and says nothing about how well.
    /// </summary>
    public decimal? WeightFor(string source, EvidenceFinality finality)
    {
        if (finality == EvidenceFinality.Engagement) return 0m;
        return Weights.TryGetValue((source, finality), out var weight) ? weight : null;
    }
}
