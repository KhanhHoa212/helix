using MediatR;

namespace Helix.Application.Features.ProficiencySummary;

/// <summary>Reads the student's summary without asking an AI: the stored one, or what to show instead.</summary>
public sealed record GetProficiencySummaryQuery(string? Language) : IRequest<ProficiencySummaryView>;

/// <summary>Writes the summary when the stored one is missing, out of date or failed. A current summary is returned as it is.</summary>
public sealed record GenerateProficiencySummaryCommand(string? Language) : IRequest<ProficiencySummaryView>;

/// <summary>One point of a summary as the model writes it: the sentence and the ids of the evidence that supports it.</summary>
public sealed record ProficiencySummaryPoint(string Text, string[] EvidenceIds);

/// <summary>What the model writes and what is stored (<c>summary_json</c>).</summary>
public sealed record ProficiencySummaryContent(
    string Summary, ProficiencySummaryPoint[] Strengths, ProficiencySummaryPoint[] Improvements, ProficiencySummaryPoint[] NextSteps);

/// <summary>
/// What the page shows. <see cref="Status"/> is one of <see cref="ProficiencySummaryStatus"/>. <see cref="Content"/> is the stored summary
/// (also while it is out of date, until a new one replaces it). <see cref="Fallback"/> is always filled when there is evidence: the page shows
/// it while a summary is being written, when writing failed, and when there is none.
/// </summary>
public sealed record ProficiencySummaryView(
    string Status,
    string Language,
    ProficiencySummaryContentView? Content,
    string? ErrorCode,
    DateTimeOffset? GeneratedAt,
    ProficiencySummaryFallback Fallback,
    ProficiencySummaryBasis Basis);

public sealed record ProficiencySummaryContentView(
    string Summary, ProficiencySummaryPointView[] Strengths, ProficiencySummaryPointView[] Improvements, ProficiencySummaryPointView[] NextSteps);

/// <summary>A point with where its evidence comes from (Placement, Speaking, Mentor), not the internal ids.</summary>
public sealed record ProficiencySummaryPointView(string Text, string[] Sources);

/// <summary>Strengths and points to work on picked by the system itself, for the page to word in the student's language.</summary>
public sealed record ProficiencySummaryFallback(ProficiencyFallbackItem[] Strengths, ProficiencyFallbackItem[] Improvements);

/// <param name="Kind">Topic (a question topic of a skill), Band (a question level of a skill) or Speaking (a pattern from speaking practice).</param>
/// <param name="Label">The topic, the level (B1…) or the speaking pattern.</param>
public sealed record ProficiencyFallbackItem(string Kind, string? Skill, string Label, int? Correct, int? Total);

/// <summary>What the summary is based on, for the line under it.</summary>
public sealed record ProficiencySummaryBasis(
    int Tests, DateTimeOffset? LatestTestAt, int SpeakingSessions, int ListeningQuizzes, int DictationGames, bool HasMentorFeedback);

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
