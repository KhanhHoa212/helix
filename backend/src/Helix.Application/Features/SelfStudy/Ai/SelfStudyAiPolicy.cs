using Helix.Application.Features.LearningCompanion;

namespace Helix.Application.Features.SelfStudy.Ai;

/// <summary>
/// Every number behind the AI questions of self-study, in one place. The infrastructure fills it from the <c>SelfStudyAi</c>
/// configuration section; without one, AI is off and self-study serves approved questions only, exactly as before.
/// </summary>
public sealed record SelfStudyAiPolicy
{
    public static SelfStudyAiPolicy Off { get; } = new();

    /// <summary>Off by default: on, the API writes AI drafts into the shared self-study bank.</summary>
    public bool Enabled { get; init; }

    /// <summary>The AI writes more for a student who has fewer unseen questions than this left at the level (two sessions).</summary>
    public int UnseenThreshold { get; init; } = 10;

    /// <summary>
    /// The AI also writes more while the student has fewer unseen AI questions than this at the level: the AI share of two
    /// sessions (<see cref="SelfStudyPolicy.AiShare"/>), so every session can have its new AI questions.
    /// </summary>
    public int DraftBuffer { get; init; } = 4;

    /// <summary>Questions asked for in one job: the unit the trial measured.</summary>
    public int QuestionsPerJob { get; init; } = 5;

    /// <summary>Unreviewed AI drafts one skill and level may hold. Full, nothing more is written until a coordinator reviews some.</summary>
    public int MaxDraftsPerCell { get; init; } = 100;

    /// <summary>
    /// Jobs one student may cause per day (Vietnam time), a safety ceiling on cost: about 12 × 5,700 tokens. Jobs the AI provider
    /// failed are not counted.
    /// </summary>
    public int MaxJobsPerStudentPerDay { get; init; } = 12;

    /// <summary>
    /// After a job that saved questions, the student's buffer is checked again after this pause, so the shared database is not kept
    /// busy while students are answering.
    /// </summary>
    public TimeSpan FollowUpPause { get; init; } = TimeSpan.FromSeconds(30);

    /// <summary>Follow-up jobs in a row after one session start or end; the next session event allows a few more.</summary>
    public int MaxFollowUps { get; init; } = 3;

    /// <summary>A job not finished by then is treated as dead (for example because the API restarted).</summary>
    public TimeSpan JobTimeout { get; init; } = TimeSpan.FromMinutes(2);

    /// <summary>After the provider failed, no job is started for this long.</summary>
    public TimeSpan ProviderCooldown { get; init; } = TimeSpan.FromMinutes(10);

    /// <summary>The skills the AI writes for. Reading uses approved passages only.</summary>
    public static readonly IReadOnlyList<string> Skills = [CompanionSkills.Grammar, CompanionSkills.Vocabulary];

    /// <summary>The levels the writer has a guide for: every level self-study practises.</summary>
    public static readonly IReadOnlyList<string> Levels = ["PreA1", "A1", "A2", "B1", "B2", "C1", "C2"];

    public bool Writes(string skill, string level) => Skills.Contains(skill) && Levels.Contains(level);
}

/// <summary>Names the AI questions leave in the catalog tables. Changing one hides what was written under the old name.</summary>
public static class SelfStudyAiNames
{
    /// <summary><c>content_jobs.kind</c> of a job that wrote self-study questions.</summary>
    public const string JobKind = "SelfStudyAi";

    /// <summary><c>content_quality_checks.policy_version</c> of the gate a served draft passed. Approval never reuses it.</summary>
    public const string GatePolicy = "self-study-gate-v1";

    /// <summary>A job whose lease ran out before it finished.</summary>
    public const string LeaseExpired = "SELF_STUDY_AI_LEASE_EXPIRED";

    /// <summary>A job that could not finish in <see cref="SelfStudyAiPolicy.JobTimeout"/>.</summary>
    public const string TimedOut = "SELF_STUDY_AI_TIMEOUT";
}
