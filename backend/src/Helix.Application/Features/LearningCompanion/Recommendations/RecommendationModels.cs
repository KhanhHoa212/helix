namespace Helix.Application.Features.LearningCompanion.Recommendations;

public enum RecommendationKind
{
    /// <summary>Take (or continue) the placement test.</summary>
    Placement,

    /// <summary>A self-study session on one skill.</summary>
    Practice,

    /// <summary>An easy first session for a student with no history yet.</summary>
    Warmup,

    /// <summary>Work on one topic that keeps going wrong (<see cref="Recommendation.Topic"/> says which, and where it opens).</summary>
    Review,
}

/// <summary>Why a recommendation was made. The screens translate these codes; the planner never writes prose.</summary>
public enum RecommendationReason
{
    PlacementInProgress,
    PlacementNeeded,
    PracticeCeilingReached,
    WeakestSkill,
    LowestLevel,
    SkillIdle,
    PlacementRecheck,
    PlacementStale,
    FirstSteps,
    KeepSharp,

    /// <summary>A topic the student keeps getting wrong, in speaking or in questions (plan 3.7, slice 3.1).</summary>
    RecurringMistake,
}

/// <summary>Where a <see cref="RecommendationKind.Review"/> opens.</summary>
public static class ReviewTargets
{
    /// <summary>The written review of the student's own speaking mistakes, the topic's first.</summary>
    public const string MistakeReview = "mistake-review";

    /// <summary>A self-study session of the topic's skill that puts the topic's questions first.</summary>
    public const string SelfStudy = "self-study";
}

/// <summary>The topic a review is about, with the numbers a screen can quote ("you said it wrong 3 times lately").</summary>
/// <param name="SpeakingTimes">Times its open speaking mistakes were made in the last <see cref="WeakTopicReader.RecentSpeakingDays"/> days.</param>
/// <param name="Answered">Questions on it the student answered (self-study, the latest placement test, mistake reviews).</param>
/// <param name="Wrong">How many of them were wrong.</param>
/// <param name="LastAt">The latest time it was said or answered.</param>
/// <param name="Opens">One of <see cref="ReviewTargets"/>.</param>
public sealed record RecommendationTopic(
    string Code, string NameEn, string NameVi, int SpeakingTimes, int Answered, int Wrong, DateTimeOffset? LastAt, string Opens);

/// <param name="Skill">The companion skill to work on. Null for a placement, which measures several.</param>
/// <param name="DetailTag">A specific point inside the skill (a grammar rule) when the evidence names one that is weak; for a review, the
/// topic's code.</param>
public sealed record Recommendation(RecommendationKind Kind, RecommendationReason Reason, string? Skill, string? DetailTag, int Minutes)
{
    /// <summary>Set for a <see cref="RecommendationKind.Review"/> only.</summary>
    public RecommendationTopic? Topic { get; init; }
}

/// <summary>A point inside a skill (a grammar rule, a sound) the student answered, with how well.</summary>
public sealed record WeakDetail(string Skill, string Tag, decimal Ratio, int Answers);

/// <summary>Everything the planner looks at. Built by <see cref="RecommendationInputReader"/>; the planner itself touches nothing else.</summary>
/// <param name="HasPlacementResult">At least one placement test finished with a saved result (a quit or cancelled test does not count).</param>
/// <param name="PlacementInProgress">A placement test is open and can be continued.</param>
/// <param name="PlacementCoolingDown">The wait after the last saved result has not passed, so a new test cannot start yet.</param>
/// <param name="TargetSkills">The skills the student chose in their profile, as companion skills.</param>
/// <param name="StudiableSkills">Skills that have enough approved questions in the self-study bank for a session.</param>
/// <param name="WeakDetails">Knowledge points the student answered in self-study lately, by skill, with how well.</param>
public sealed record RecommendationInput(
    CompanionState State,
    bool HasPlacementResult,
    bool PlacementInProgress,
    bool PlacementCoolingDown,
    IReadOnlyCollection<string> TargetSkills,
    IReadOnlyCollection<string> StudiableSkills,
    IReadOnlyCollection<WeakDetail> WeakDetails,
    DateTimeOffset Now)
{
    /// <summary>Recorded mistakes (from speaking) a written review still has to work on. The planner ignores it.</summary>
    public int OpenMistakeCount { get; init; }

    /// <summary>Skills whose practice has hit the +LevelReach ceiling below C2 and already passed the level-up bar there.</summary>
    public IReadOnlyCollection<string> CeilingReadySkills { get; init; } = [];

    /// <summary>When the placement retake wait ends, or null when nothing is holding a new placement back.</summary>
    public DateTimeOffset? RetakeAvailableAt { get; init; }

    /// <summary>How the student does on each topic (<see cref="WeakTopicReader"/>), for the review rule.</summary>
    public IReadOnlyList<WeakTopic> WeakTopics { get; init; } = [];
}

/// <summary>What <see cref="RecommendationInputReader.ReadSnapshotAsync"/> read and decided, so a caller does not read any of it again.</summary>
/// <param name="Input">What the planner was given, including the skills that reached the practice ceiling.</param>
/// <param name="SessionsReady">False until the self-study tables exist.</param>
/// <param name="Sessions">The student's open and recent finished self-study sessions (empty while the tables do not exist).</param>
/// <param name="Standings">Where the practice of each self-study skill stands.</param>
/// <param name="Items">The planner's answer: the main recommendation first.</param>
public sealed record RecommendationSnapshot(
    RecommendationInput Input,
    bool SessionsReady,
    Helix.Application.Features.SelfStudy.SelfStudyOverview Sessions,
    IReadOnlyDictionary<string, Helix.Application.Features.SelfStudy.LevelStanding> Standings,
    IReadOnlyList<Recommendation> Items);

/// <summary>
/// Every number behind the recommendations, in one place. They are a rule-based starting point nobody has calibrated against real
/// students yet; change them here once there is data.
/// </summary>
public sealed record RecommendationPolicy
{
    public static RecommendationPolicy Default { get; } = new();

    /// <summary>One main recommendation and two others.</summary>
    public int MaxItems { get; init; } = 3;

    /// <summary>A skill the student chose as a goal and has not touched for this many days is "idle".</summary>
    public int SkillIdleDays { get; init; } = 7;

    /// <summary>The newest measured level of the placement skills is stale after this many days.</summary>
    public int PlacementStaleDays { get; init; } = 14;

    /// <summary>A skill needs at least this many approved question sets in the self-study bank to be offered.</summary>
    public int MinStudiableSets { get; init; } = 3;

    /// <summary>A weak point counts when the student answered at least this many questions on it, and got less than <see cref="WeakDetailRatio"/>.</summary>
    public int MinDetailAnswers { get; init; } = 3;
    public decimal WeakDetailRatio { get; init; } = 0.6m;

    public int PracticeMinutes { get; init; } = 10;
    public int WarmupMinutes { get; init; } = 5;

    /// <summary>A mistake review is five questions; a topic's self-study set is short too.</summary>
    public int ReviewMinutes { get; init; } = 5;

    /// <summary>A guess: the first real test took about seven minutes, the time limit is thirty.</summary>
    public int PlacementMinutes { get; init; } = 20;

    /// <summary>The ranking confidence the skill state itself uses to name a weakest skill.</summary>
    public decimal RankingConfidence { get; init; } = CompanionEvidencePolicy.Default.RankingConfidence;
}
