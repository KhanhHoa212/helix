using Helix.Application.Features.LearningCompanion;
using Helix.Application.Features.LearningCompanion.Recommendations;

namespace Helix.Application.Features.SelfStudy;

// The values a self-study row may carry. The migration writes these lists literally, so changing one is a new migration.

public static class SelfStudyStatuses
{
    public const string InProgress = "InProgress";
    public const string Completed = "Completed";
    public const string Abandoned = "Abandoned";
    public static readonly IReadOnlyList<string> All = [InProgress, Completed, Abandoned];
}

public static class SelfStudySources
{
    /// <summary>A question a coordinator approved.</summary>
    public const string Approved = "Approved";

    /// <summary>An AI question nobody has reviewed yet (served from stage 2 on). Its answers never score the profile.</summary>
    public const string AiDraft = "AiDraft";
    public static readonly IReadOnlyList<string> All = [Approved, AiDraft];
}

public static class SelfStudyReportReasons
{
    public const string WrongAnswer = "WrongAnswer";
    public const string Ambiguous = "Ambiguous";
    public const string BadExplanation = "BadExplanation";
    public const string Typo = "Typo";
    public const string Other = "Other";
    public static readonly IReadOnlyList<string> All = [WrongAnswer, Ambiguous, BadExplanation, Typo, Other];
}

public static class SelfStudyReportStatuses
{
    public const string Open = "Open";
    public const string Resolved = "Resolved";
    public static readonly IReadOnlyList<string> All = [Open, Resolved];
}

/// <summary>Why a session was started: a recommendation reason, or the student's own choice.</summary>
public static class SelfStudyReasons
{
    public const string StudentChoice = "StudentChoice";
    public static readonly IReadOnlyList<string> All = [StudentChoice, .. Enum.GetNames<RecommendationReason>()];
}

/// <summary>Conflict and availability codes the screen translates.</summary>
public static class SelfStudyCodes
{
    public const string Unavailable = "SELF_STUDY_UNAVAILABLE";
    public const string NoContent = "SELF_STUDY_NO_CONTENT";
    public const string AlreadyAnswered = "SELF_STUDY_ALREADY_ANSWERED";
    public const string SessionClosed = "SELF_STUDY_SESSION_CLOSED";
    public const string NotAnswered = "SELF_STUDY_NOT_ANSWERED";
    public const string AlreadyReported = "SELF_STUDY_ALREADY_REPORTED";
    public const string ReportLimit = "SELF_STUDY_REPORT_LIMIT";
    public const string Changed = "SELF_STUDY_CHANGED";
}

/// <summary>
/// Every number behind self-study, in one place. They are a rule-based starting point nobody has calibrated against real students
/// yet; change them here once there is data.
/// </summary>
public sealed record SelfStudyPolicy
{
    public static SelfStudyPolicy Default { get; } = new();

    /// <summary>The skills self-study offers. A reading session is one passage with all its questions.</summary>
    public static readonly IReadOnlyList<string> Skills = [CompanionSkills.Grammar, CompanionSkills.Vocabulary, CompanionSkills.Reading];

    public static readonly IReadOnlyList<string> Levels = ["PreA1", "A1", "A2", "B1", "B2", "C1", "C2"];

    /// <summary>Questions in a Grammar or Vocabulary session.</summary>
    public int QuestionsPerSession { get; init; } = 5;

    /// <summary>Where a skill with no measured level starts.</summary>
    public string StartLevel { get; init; } = "A1";

    /// <summary>A session counts toward the profile (and toward the level) with at least this many scored answers.</summary>
    public int MinScoredAnswers { get; init; } = 3;

    /// <summary>Two sessions in a row at this level or better move the next one a level up; at or below the lower share, a level down.</summary>
    public decimal LevelUpRatio { get; init; } = 0.8m;
    public decimal LevelDownRatio { get; init; } = 0.4m;

    /// <summary>Sessions older than this do not decide the practice level any more.</summary>
    public int LevelHistoryDays { get; init; } = 180;

    /// <summary>Answers newer than this are looked at when naming a weak point.</summary>
    public int WeakPointDays { get; init; } = 90;

    public int MaxReportsPerDay { get; init; } = 10;
    public int MaxReportNoteLength { get; init; } = 500;
}
