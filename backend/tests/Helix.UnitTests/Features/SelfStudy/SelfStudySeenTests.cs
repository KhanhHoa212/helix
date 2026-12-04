using Helix.Application.Features.SelfStudy;
using Helix.Domain.Entities;

namespace Helix.UnitTests.Features.SelfStudy;

/// <summary>
/// A question counts as met only once it was answered, or while it waits in the open session. A session closed at once must not
/// use up the level's new questions.
/// </summary>
public class SelfStudySeenTests
{
    private static readonly DateTimeOffset Now = SelfStudyFixture.Now;

    private static SelfStudySession AddSession(SelfStudyFixture f, long id, string status, params (long Family, bool? Correct)[] items)
    {
        var session = new SelfStudySession
        {
            Id = id, StudentId = SelfStudyFixture.StudentId, Skill = "Vocabulary", PracticeLevel = "C2", Status = status,
            ReasonCode = SelfStudyReasons.StudentChoice, QuestionCount = items.Length, CreatedAt = Now.AddHours(-id),
        };
        foreach (var (family, correct) in items)
            session.Items.Add(new SelfStudyItem
            {
                Id = id * 100 + family, Session = session, SessionId = id, FamilyId = family, QuestionVersionId = family,
                Source = SelfStudySources.Approved, IsCorrect = correct, AnsweredAt = correct is null ? null : Now.AddHours(-id),
            });
        f.Sessions.Add(session);
        f.Items.AddRange(session.Items);
        return session;
    }

    [Fact]
    public async Task Seen_QuestionsLeftUnansweredInAClosedSession_AreStillNew()
    {
        var f = new SelfStudyFixture();
        AddSession(f, 1, SelfStudyStatuses.Abandoned, (11, null), (12, null), (13, null)); // closed at once
        AddSession(f, 2, SelfStudyStatuses.Completed, (21, true), (22, false), (23, null)); // ended early, one skipped

        var (seen, wrong) = await SelfStudyHistory.SeenAsync(f.Context.Object, SelfStudyFixture.StudentId, CancellationToken.None);

        Assert.Equal([21L, 22L], seen.Keys.Order());
        Assert.Equal([22L], wrong);
    }

    [Fact]
    public async Task Seen_TheOpenSession_HoldsItsQuestions()
    {
        var f = new SelfStudyFixture();
        AddSession(f, 1, SelfStudyStatuses.InProgress, (11, null), (12, true));

        var seen = await SelfStudyHistory.SeenFamiliesAsync(f.Context.Object, SelfStudyFixture.StudentId, CancellationToken.None);

        Assert.Equal([11L, 12L], seen.Keys.Order());
    }
}
