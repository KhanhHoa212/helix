using System.Text.Json;
using Helix.Application.Features.LearningCompanion;
using Helix.Domain.Entities;

namespace Helix.Application.Features.SelfStudy;

/// <summary>Which answers count, and what a finished session leaves in the evidence ledger. Pure.</summary>
public static class SelfStudyScoring
{
    /// <summary>
    /// Whether an answer to this item moves the practice level: the student meets the question for the first time and it is at the
    /// session's level. Approved questions and AI questions that passed the gate both count. A question seen before is practice,
    /// and a question from another level (the easier ones that fill a session when the level runs out) says nothing about this one.
    /// </summary>
    public static bool Scores(SelfStudyItem item, string practiceLevel) =>
        !item.IsReview && LevelOf(item) == practiceLevel;

    /// <summary>
    /// Whether an answer goes into the profile's score as well: only questions a coordinator approved, because an unreviewed AI
    /// question may be wrong.
    /// </summary>
    public static bool ScoresProfile(SelfStudyItem item, string practiceLevel) =>
        item.Source == SelfStudySources.Approved && Scores(item, practiceLevel);

    /// <summary>An answered item that <see cref="Scores"/>.</summary>
    public static bool Counts(SelfStudyItem item, string practiceLevel) =>
        item.AnsweredAt is not null && Scores(item, practiceLevel);

    /// <summary>The answers that move the practice level.</summary>
    public static (int Scored, int ScoredCorrect) Tally(IEnumerable<SelfStudyItem> items, string practiceLevel) =>
        Count(items.Where(item => Counts(item, practiceLevel)));

    /// <summary>The answers that go into the profile's score.</summary>
    public static (int Scored, int ScoredCorrect) TallyProfile(IEnumerable<SelfStudyItem> items, string practiceLevel) =>
        Count(items.Where(item => item.AnsweredAt is not null && ScoresProfile(item, practiceLevel)));

    private static (int Scored, int ScoredCorrect) Count(IEnumerable<SelfStudyItem> counted)
    {
        var list = counted.ToList();
        return (list.Count, list.Count(item => item.IsCorrect == true));
    }

    /// <summary>
    /// The one ledger row of a finished session: a score when enough answers count, otherwise only the fact that the student
    /// studied. Null when nothing was answered. It is an estimate, so it never sets a level.
    /// </summary>
    public static LearningEvidenceDraft? Evidence(SelfStudySession session, IReadOnlyCollection<SelfStudyItem> items,
        DateTimeOffset now, SelfStudyPolicy? policy = null)
    {
        var rules = policy ?? SelfStudyPolicy.Default;
        if (!items.Any(item => item.AnsweredAt is not null)) return null;

        var (scored, scoredCorrect) = TallyProfile(items, session.PracticeLevel);
        var measured = scored >= rules.MinScoredAnswers;
        return new LearningEvidenceDraft(
            session.StudentId,
            EvidenceSources.SelfStudy,
            $"self-study:{session.Id}",
            session.Skill,
            measured ? EvidenceFinality.Provisional : EvidenceFinality.Engagement,
            measured ? (decimal)scoredCorrect / scored : null,
            now,
            $"selfstudy:{session.Id}",
            DetailJson: JsonSerializer.Serialize(new
            {
                scored,
                scoredCorrect,
                correct = items.Count(item => item.IsCorrect == true),
                total = items.Count,
                level = session.PracticeLevel,
            }));
    }

    /// <summary>The level the question had when it was given, from the item's own copy.</summary>
    private static string? LevelOf(SelfStudyItem item)
    {
        try { return SelfStudySnapshots.Question(item.SnapshotJson).Cefr; }
        catch (Exception exception) when (exception is JsonException or InvalidOperationException) { return null; }
    }
}
