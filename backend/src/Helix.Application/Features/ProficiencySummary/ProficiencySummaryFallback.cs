namespace Helix.Application.Features.ProficiencySummary;

/// <summary>
/// The strengths and points to work on the system picks by itself from the evidence pack, with no AI. The page words them in the student's
/// language and shows them while a summary is written, when writing failed, or when there is none. Topics are named as the Learning Hub
/// names them, in the page's language; a mistake from speaking practice by its topic, never by the rule tag written on it.
/// </summary>
public static class ProficiencySummaryFallbackRules
{
    /// <summary>A question level only counts as held (or as where a skill breaks) with this many answers at it.</summary>
    public const int MinBandAnswers = 3;
    /// <summary>At most this many strengths and points to work on.</summary>
    public const int MaxPicks = 3;

    private static readonly string[] CefrOrder = ["PreA1", "A1", "A2", "B1", "B2", "C1", "C2"];

    public static ProficiencySummaryFallback Build(ProficiencyEvidence evidence, string language)
    {
        static decimal Share(int correct, int total) => total == 0 ? 0 : (decimal)correct / total;
        static int Rank(string cefr) => Array.IndexOf(CefrOrder, cefr);
        string Name(string? code, string? fallback) => ProficiencyTopics.Name(code, fallback, language);

        // The placement test's topics first, then the topics practised since: the test is the measurement, practice what followed it.
        var strengths = evidence.Topics.Where(t => t.Signal == TopicSignal.Strong)
            .OrderByDescending(t => Share(t.Correct, t.Total)).ThenByDescending(t => t.Total).ThenBy(t => t.Id, StringComparer.Ordinal)
            .Select(t => new ProficiencyFallbackItem("Topic", t.Skill, Name(t.Code, t.Topic), t.Correct, t.Total))
            .Concat(evidence.PracticeTopics.Where(p => p.Signal == TopicSignal.Strong)
                .OrderByDescending(p => Share(p.Correct, p.Total)).ThenByDescending(p => p.Total).ThenBy(p => p.Id, StringComparer.Ordinal)
                .Select(p => new ProficiencyFallbackItem("Topic", p.Skill, Name(p.Code, p.Code), p.Correct, p.Total)))
            // The highest question level each skill held (most answers right).
            .Concat(evidence.Bands.Where(b => b.Total >= MinBandAnswers && Share(b.Correct, b.Total) >= ProficiencyEvidenceRules.StrongShare)
                .GroupBy(b => b.Skill).Select(g => g.OrderByDescending(b => Rank(b.Cefr)).First())
                .OrderByDescending(b => Rank(b.Cefr)).ThenBy(b => b.Id, StringComparer.Ordinal)
                .Select(b => new ProficiencyFallbackItem("Band", b.Skill, b.Cefr, b.Correct, b.Total)))
            .DistinctBy(i => (i.Kind, i.Skill, i.Label))
            .Take(MaxPicks)
            .ToArray();

        var improvements = evidence.Topics.Where(t => t.Signal == TopicSignal.Weak)
            .OrderBy(t => Share(t.Correct, t.Total)).ThenByDescending(t => t.Total).ThenBy(t => t.Id, StringComparer.Ordinal)
            .Select(t => new ProficiencyFallbackItem("Topic", t.Skill, Name(t.Code, t.Topic), t.Correct, t.Total))
            .Concat(evidence.PracticeTopics.Where(p => p.Signal == TopicSignal.Weak)
                .OrderBy(p => Share(p.Correct, p.Total)).ThenByDescending(p => p.Total).ThenBy(p => p.Id, StringComparer.Ordinal)
                .Select(p => new ProficiencyFallbackItem("Topic", p.Skill, Name(p.Code, p.Code), p.Correct, p.Total)))
            // The lowest question level where each skill starts to break (most answers wrong).
            .Concat(evidence.Bands.Where(b => b.Total >= MinBandAnswers && Share(b.Correct, b.Total) <= ProficiencyEvidenceRules.WeakShare)
                .GroupBy(b => b.Skill).Select(g => g.OrderBy(b => Rank(b.Cefr)).First())
                .OrderBy(b => Rank(b.Cefr)).ThenBy(b => b.Id, StringComparer.Ordinal)
                .Select(b => new ProficiencyFallbackItem("Band", b.Skill, b.Cefr, b.Correct, b.Total)))
            .Concat(evidence.SpeakingPatterns.Select(p => new ProficiencyFallbackItem("Speaking", null, Name(p.TopicCode, p.TopicCode), null, null)))
            .DistinctBy(i => (i.Kind, i.Skill, i.Label))
            .Take(MaxPicks)
            .ToArray();

        return new ProficiencySummaryFallback(strengths, improvements);
    }

    public static ProficiencySummaryBasis Basis(ProficiencyEvidence evidence) =>
        new(evidence.Tests, evidence.LatestTestAt, evidence.Activity.SpeakingSessions, evidence.Activity.ListeningQuizzes,
            evidence.Activity.DictationGames, evidence.Mentor is not null, evidence.TestsRead, evidence.Activity.SelfStudySets);
}
