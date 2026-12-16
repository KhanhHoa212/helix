using MediatR;

namespace Helix.Application.Features.ProficiencySummary;

/// <summary>Reads the student's summary without asking an AI: the stored one, or what to show instead.</summary>
public sealed record GetProficiencySummaryQuery(string? Language) : IRequest<ProficiencySummaryView>;

/// <summary>Writes the summary when the stored one is missing, out of date or failed. A current summary is returned as it is.</summary>
public sealed record GenerateProficiencySummaryCommand(string? Language) : IRequest<ProficiencySummaryView>;

/// <summary>The model's assessment of one skill, in a tutor's words: what the student can already do, what holds them back (named language
/// points, not scores), and what to master next. <see cref="EvidenceIds"/> must cite evidence of that skill.</summary>
public sealed record ProficiencySkillAssessment(string Skill, string CanDo, string WorkOn, string NextGoal, string[] EvidenceIds);

/// <summary>One concrete thing to do next, for one skill when it is about one.</summary>
public sealed record ProficiencyNextStep(string Text, string? Skill);

/// <summary>What the model writes and what is stored (<c>summary_json</c>), prompt version 4: no headline or closing line, which the page
/// does not show.</summary>
public sealed record ProficiencySummaryContent(string Overview, ProficiencySkillAssessment[] Skills, ProficiencyNextStep[] NextSteps);

/// <summary>
/// What the page shows. <see cref="Status"/> is one of <see cref="ProficiencySummaryStatus"/>. <see cref="Content"/> is the stored summary
/// (also while it is out of date, until a new one replaces it). <see cref="Fallback"/> and <see cref="SkillBasis"/> come from the evidence
/// itself: the page shows them while a summary is being written, when writing failed, and next to each skill as its basis.
/// </summary>
public sealed record ProficiencySummaryView(
    string Status,
    string Language,
    ProficiencySummaryContentView? Content,
    string? ErrorCode,
    DateTimeOffset? GeneratedAt,
    ProficiencySummaryFallback Fallback,
    ProficiencySummaryBasis Basis,
    ProficiencySkillBasis[] SkillBasis);

public sealed record ProficiencySummaryContentView(string Overview, ProficiencySkillAssessmentView[] Skills, ProficiencyNextStep[] NextSteps);

/// <param name="Verdict">Decided by the system from the measured levels (<see cref="SkillVerdicts"/>), never by the model.</param>
/// <param name="Sources">Where the cited evidence comes from: Placement, Practice, Speaking, Mentor.</param>
public sealed record ProficiencySkillAssessmentView(
    string Skill, string? Level, string Verdict, string CanDo, string WorkOn, string NextGoal, string[] Sources);

/// <summary>What the evidence says about one skill, for the small "basis" line under its assessment.</summary>
public sealed record ProficiencySkillBasis(
    string Skill, string? Level, string Verdict, ProficiencyBandBasis[] Bands, string[] StrongTopics, string[] WeakTopics);

public sealed record ProficiencyBandBasis(string Level, int Correct, int Total);

/// <summary>Strengths and points to work on picked by the system itself, for the page to word in the student's language.</summary>
public sealed record ProficiencySummaryFallback(ProficiencyFallbackItem[] Strengths, ProficiencyFallbackItem[] Improvements);

/// <param name="Kind">Topic (a topic of a skill, from the test or from practice), Band (a question level of a skill) or Speaking (a mistake
/// from speaking practice).</param>
/// <param name="Label">The topic's name in the page's language, the level (B1…) or the topic of the speaking mistake.</param>
public sealed record ProficiencyFallbackItem(string Kind, string? Skill, string Label, int? Correct, int? Total);

/// <summary>What the summary is based on, for the line under it.</summary>
/// <param name="Tests">Every finished placement test.</param>
/// <param name="TestsRead">The newest tests whose answers the summary reads (<see cref="ProficiencyEvidenceRules.TestWindow"/> at most).</param>
/// <param name="SelfStudySets">Self-study sets finished in the last 30 days, like the other practice counts.</param>
public sealed record ProficiencySummaryBasis(
    int Tests, DateTimeOffset? LatestTestAt, int SpeakingSessions, int ListeningQuizzes, int DictationGames, bool HasMentorFeedback,
    int TestsRead = 0, int SelfStudySets = 0);

public static class ProficiencySummaryStatus
{
    /// <summary>The database has no summary table yet (its migration is not applied).</summary>
    public const string Unavailable = "Unavailable";
    /// <summary>No finished placement test with graded answers: nothing is asked of an AI.</summary>
    public const string NotEnoughEvidence = "NotEnoughEvidence";
    public const string Missing = "Missing";
    /// <summary>A summary exists but the evidence (or the prompt) changed since: the page asks for a new one.</summary>
    public const string Stale = "Stale";
    public const string Generating = "Generating";
    public const string Ready = "Ready";
    public const string Failed = "Failed";
}
