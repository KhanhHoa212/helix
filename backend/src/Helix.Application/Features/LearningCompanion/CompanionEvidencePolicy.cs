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

    /// <summary>Total (aged) weight at which a skill's confidence reaches 1: about three placement tests.</summary>
    public decimal ConfidenceFullWeight { get; init; } = 3m;

    /// <summary>Below this confidence a skill is only "Emerging": there is too little to say anything about it.</summary>
    public decimal EmergingConfidence { get; init; } = 0.3m;

    /// <summary>Score and confidence a skill needs to be "Solid".</summary>
    public decimal SolidScore { get; init; } = 0.7m;
    public decimal SolidConfidence { get; init; } = 0.6m;

    /// <summary>A skill is only named the weakest or strongest once its confidence reaches this.</summary>
    public decimal RankingConfidence { get; init; } = 0.6m;

    /// <summary>
    /// Fewer answers than this on one skill (a short mistake review, a short listening quiz) are too few to score it: the row only shows the
    /// student practised. Self-study keeps its own rule (<c>SelfStudyPolicy.MinScoredAnswers</c>), with the same value.
    /// </summary>
    public int MinScoredAnswers { get; init; } = 3;

    private static readonly Dictionary<(string Source, EvidenceFinality Finality), decimal> Weights = new()
    {
        [(EvidenceSources.Placement, EvidenceFinality.Final)] = 1.0m,
        // A placement that answered enough but showed no level: it says where the student is weak, but sets no level.
        [(EvidenceSources.Placement, EvidenceFinality.Provisional)] = 0.5m,
        [(EvidenceSources.SelfStudy, EvidenceFinality.Provisional)] = 0.4m,
        [(EvidenceSources.SpeakingSession, EvidenceFinality.Provisional)] = 0.6m,
        [(EvidenceSources.SpeakingAssessment, EvidenceFinality.Final)] = 1.0m,
        [(EvidenceSources.ListeningQuiz, EvidenceFinality.Provisional)] = 0.4m,
        [(EvidenceSources.ListeningDictation, EvidenceFinality.Provisional)] = 0.4m,
        [(EvidenceSources.FixIt, EvidenceFinality.Provisional)] = 0.4m,
        [(EvidenceSources.Workout, EvidenceFinality.Provisional)] = 0.4m,
        [(EvidenceSources.Vocabulary, EvidenceFinality.Provisional)] = 0.3m,
        // Questions the mentor checked and the server graded, but answered at home: more than a self-study set, less than a test.
        [(EvidenceSources.ClassExercise, EvidenceFinality.Provisional)] = 0.6m,
    };

    /// <summary>
    /// A source that measures some skills better than others. A speaking call's grammar part only checks the sentences the student happened to
    /// say, so it counts for less than its pronunciation part, which the pronunciation service measures (decision D2, 2026-12-11).
    /// </summary>
    private static readonly Dictionary<(string Source, EvidenceFinality Finality, string Skill), decimal> SkillWeights = new()
    {
        [(EvidenceSources.SpeakingSession, EvidenceFinality.Provisional, CompanionSkills.Grammar)] = 0.3m,
        [(EvidenceSources.SpeakingSession, EvidenceFinality.Provisional, CompanionSkills.Pronunciation)] = 0.6m,
    };

    /// <summary>
    /// The weight a new evidence row gets, or null when the source may not claim that finality (a speaking session is
    /// never Final). Engagement always weighs 0: it shows the student studied and says nothing about how well.
    /// </summary>
    public decimal? WeightFor(string source, EvidenceFinality finality, string? skill = null)
    {
        if (finality == EvidenceFinality.Engagement) return 0m;
        if (skill is not null && SkillWeights.TryGetValue((source, finality, skill), out var skillWeight)) return skillWeight;
        return Weights.TryGetValue((source, finality), out var weight) ? weight : null;
    }
}
