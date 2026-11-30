using System.Text.Json;
using Helix.Application.Features.LearningCompanion;
using Helix.Domain.Entities;

namespace Helix.Application.Features.SelfStudy;

/// <summary>Which answers count, and what a finished session leaves in the evidence ledger. Pure.</summary>
public static class SelfStudyScoring
{
    /// <summary>
    /// An answer measures something only when a coordinator approved the question and the student met it for the first time:
    /// a question seen before is practice, and an unreviewed AI question may be wrong.
    /// </summary>
    public static bool Counts(SelfStudyItem item) =>
        item.AnsweredAt is not null && !item.IsReview && item.Source == SelfStudySources.Approved;

    public static (int Scored, int ScoredCorrect) Tally(IEnumerable<SelfStudyItem> items)
    {
        var counted = items.Where(Counts).ToList();
        return (counted.Count, counted.Count(item => item.IsCorrect == true));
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

        var (scored, scoredCorrect) = Tally(items);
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
}
