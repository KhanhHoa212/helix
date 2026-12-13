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

    /// <summary>The questions answered wrong in a finished session, practised again. Nothing of such a session is scored.</summary>
    public const string RetryMistakes = "RetryMistakes";
    public static readonly IReadOnlyList<string> All = [StudentChoice, RetryMistakes, .. Enum.GetNames<RecommendationReason>()];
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
    public const string NothingToRetry = "SELF_STUDY_NOTHING_TO_RETRY";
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

    /// <summary>Questions in a Grammar or Vocabulary session when the student does not choose.</summary>
    public int QuestionsPerSession { get; init; } = 5;

    /// <summary>The session sizes a student may choose for Grammar and Vocabulary.</summary>
    public static readonly IReadOnlyList<int> QuestionCounts = [5, 10, 15, 20];

    /// <summary>
    /// The share of a Grammar or Vocabulary session given to AI questions at the level, the student's weak points first, even while
    /// the bank still has approved ones. When the approved questions at the level run out, AI questions fill the rest as well.
    /// </summary>
    public decimal AiShare { get; init; } = 0.3m;

    /// <summary>At most this share of a session is review, and only of questions the student last answered wrong. Often none.</summary>
    public decimal ReviewShare { get; init; } = 0.1m;

    /// <summary>
    /// When nothing new is left at the level or below, at most this share of a session is new questions one level up before older
    /// review is used. They are practice: they do not count toward the level.
    /// </summary>
    public decimal HarderShare { get; init; } = 0.3m;

    /// <summary>Places for harder questions before review: 5 → 2, 10 → 3, 15 → 5, 20 → 6.</summary>
    public int HarderSlots(int count) => (int)Math.Round(count * HarderShare, MidpointRounding.AwayFromZero);

    /// <summary>AI places in a session of this size: 5 → 2, 10 → 3, 15 → 5, 20 → 6.</summary>
    public int AiSlots(int count) => (int)Math.Round(count * AiShare, MidpointRounding.AwayFromZero);

    /// <summary>
    /// A question answered wrong is reviewed only once this long has passed since it was given, so it does not come straight back
    /// in the next session.
    /// </summary>
    public TimeSpan ReviewAfter { get; init; } = TimeSpan.FromHours(24);

    /// <summary>Review places in a session of this size: 5 → 0, 10 and 15 → 1, 20 → 2.</summary>
    public int ReviewSlots(int count) => (int)Math.Floor(count * ReviewShare);

    /// <summary>
    /// A Grammar or Vocabulary session with nothing new in it (every question review, so nothing counts) is cut to this many
    /// questions, whatever size the student chose: a short review while new questions are being written, not a long set that
    /// counts for nothing.
    /// </summary>
    public int ReviewOnlyQuestions { get; init; } = 5;

    /// <summary>
    /// A set left open is kept for "Continue" until nobody has touched it (started it or answered in it) for this long; then the
    /// Learning Hub ends it (<see cref="Commands.LeaveOpenSelfStudySessionsCommand"/>).
    /// </summary>
    public TimeSpan OpenSetIdleTime { get; init; } = TimeSpan.FromHours(6);

    /// <summary>Where a skill with no measured level starts.</summary>
    public string StartLevel { get; init; } = "A1";

    /// <summary>A session counts toward the profile (and toward the level) with at least this many scored answers.</summary>
    public int MinScoredAnswers { get; init; } = 3;

    /// <summary>The practice level is judged on this many latest answers that count at the current level, however many sessions.</summary>
    public int LevelWindow { get; init; } = 20;

    /// <summary>A full window with at least this many right answers (80%) moves practice a level up...</summary>
    public int LevelUpCorrect { get; init; } = 16;

    /// <summary>...when those answers come from at least this many sessions, so one lucky session is not enough.</summary>
    public int LevelUpMinSessions { get; init; } = 2;

    /// <summary>A full window with at most this many right answers (40%) moves it a level down.</summary>
    public int LevelDownCorrect { get; init; } = 8;

    /// <summary>
    /// How far practice may move from the measured level, up or down: from PreA1 it can climb to A2. A new placement result moves
    /// the range with it.
    /// </summary>
    public int LevelReach { get; init; } = 2;

    /// <summary>Sessions older than this do not decide the practice level any more.</summary>
    public int LevelHistoryDays { get; init; } = 180;

    /// <summary>Answers newer than this are looked at when naming a weak point.</summary>
    public int WeakPointDays { get; init; } = 90;

    public int MaxReportsPerDay { get; init; } = 10;
    public int MaxReportNoteLength { get; init; } = 500;
}
