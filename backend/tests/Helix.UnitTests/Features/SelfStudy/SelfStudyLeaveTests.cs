using Helix.Application.Contracts.Services;
using Helix.Application.Features.SelfStudy;
using Helix.Application.Features.SelfStudy.Commands;
using Helix.Domain.Entities;
using Moq;

namespace Helix.UnitTests.Features.SelfStudy;

/// <summary>
/// Walking away from a session ends it: with answers it counts as ended early, with none it is dropped and its questions are new
/// again. Nothing is left "in progress" except right after a tap on Start, or, when the Learning Hub asks, a set touched lately
/// that waits for "Continue".
/// </summary>
public class SelfStudyLeaveTests
{
    private static SelfStudyFixture Bank()
    {
        var f = new SelfStudyFixture();
        for (var id = 1; id <= 8; id++) f.AddQuestion(id);
        return f;
    }

    [Fact]
    public async Task Start_WithAnOpenSessionThatHasAnswers_CountsItAndStartsANewOne()
    {
        var f = Bank();
        var open = f.AddSession("Grammar", SelfStudyStatuses.InProgress, "A1", daysAgo: 1, answers: [true, true, true, null]);

        var started = await f.Start.Handle(new StartSelfStudySessionCommand("Grammar"), CancellationToken.None);

        Assert.NotEqual(open.Id, started.Id);
        Assert.Equal(SelfStudyStatuses.Completed, open.Status);
        Assert.Single(f.Ledger); // the answers of the session left behind count
        Assert.Equal(SelfStudyStatuses.InProgress, started.Status);
    }

    [Fact]
    public async Task Start_WithAnUntouchedOpenSessionFromEarlier_DropsIt()
    {
        var f = Bank();
        var open = f.AddSession("Grammar", SelfStudyStatuses.InProgress, "A1", daysAgo: 1, answers: [null, null]);

        var started = await f.Start.Handle(new StartSelfStudySessionCommand("Grammar"), CancellationToken.None);

        Assert.NotEqual(open.Id, started.Id);
        Assert.Equal(SelfStudyStatuses.Abandoned, open.Status);
        Assert.Empty(f.Ledger);
    }

    [Fact]
    public async Task Start_TwiceInARow_GivesTheSameSession()
    {
        var f = Bank();

        var first = await f.Start.Handle(new StartSelfStudySessionCommand("Grammar"), CancellationToken.None);
        var second = await f.Start.Handle(new StartSelfStudySessionCommand("Grammar"), CancellationToken.None);

        Assert.Equal(first.Id, second.Id);
        Assert.Single(f.Sessions);
    }

    [Fact]
    public async Task LeaveOpen_EndsEveryOpenSession_CountingOnlyThoseWithAnswers()
    {
        var f = Bank();
        var answered = f.AddSession("Grammar", SelfStudyStatuses.InProgress, "A1", answers: [true, false, null]);
        var untouched = f.AddSession("Vocabulary", SelfStudyStatuses.InProgress, "A1", daysAgo: 1, answers: [null, null]);
        var finished = f.AddSession("Reading", SelfStudyStatuses.Completed, "A1", answers: [true]);

        var closed = await f.End.Handle(new LeaveOpenSelfStudySessionsCommand(), CancellationToken.None);

        Assert.Equal(2, closed);
        Assert.Equal(SelfStudyStatuses.Completed, answered.Status);
        Assert.Equal(SelfStudyStatuses.Abandoned, untouched.Status);
        Assert.Equal(SelfStudyStatuses.Completed, finished.Status);
        Assert.Single(f.Ledger);
    }

    [Fact]
    public async Task LeaveOpen_DatesTheSessionAndItsLedgerRowByTheLastAnswer()
    {
        // A set answered yesterday and closed today belongs to yesterday: the daily plan and the study streak read its end.
        var f = Bank();
        var open = f.AddSession("Grammar", SelfStudyStatuses.InProgress, "A1", daysAgo: 1, answers: [true, false, null]);
        var lastAnswer = SelfStudyFixture.Now.AddDays(-1).AddMinutes(3);
        open.Items.Single(i => i.Position == 2).AnsweredAt = lastAnswer;

        await f.End.Handle(new LeaveOpenSelfStudySessionsCommand(), CancellationToken.None);

        Assert.Equal(SelfStudyStatuses.Completed, open.Status);
        Assert.Equal(lastAnswer, open.EndedAt);
        Assert.Equal(lastAnswer, Assert.Single(f.Ledger).OccurredAt);
        Assert.True(open.UpdatedAt > lastAnswer, "the concurrency token still moves to the moment of the change");
    }

    [Fact]
    public async Task LeaveOpen_ASetStartedBeforeANewPlacement_DoesNotPullPracticeBackToItsLevel()
    {
        // As student 27's grammar on 14 December: a PreA1 set answered in part the day before, a placement that measured A2, and
        // the Learning Hub closing the set 20 seconds later. The next grammar set is at A2.
        var f = Bank();
        var open = f.AddSession("Grammar", SelfStudyStatuses.InProgress, "PreA1", daysAgo: 1,
            answers: [true, true, false, false, false, false, null, null]);
        foreach (var item in open.Items)
            f.Versions.Add(new QuestionContentVersion { Id = item.QuestionVersionId, TargetCefr = "PreA1" });
        f.PlacedAt(SelfStudyFixture.Now.AddSeconds(-20), grammar: "A2", vocabulary: "A2", reading: "A2");

        await f.End.Handle(new LeaveOpenSelfStudySessionsCommand(), CancellationToken.None);

        Assert.Equal(SelfStudyStatuses.Completed, open.Status);
        Assert.Equal("A2", await SelfStudyHistory.PracticeLevelAsync(f.Context.Object, SelfStudyFixture.StudentId, "Grammar",
            SelfStudyFixture.Now, SelfStudyPolicy.Default, CancellationToken.None));
    }

    [Fact]
    public async Task LeaveOpen_AsksTheAiToPrepareTheSkillsNotJustChecked()
    {
        var f = Bank();
        f.AddSession("Grammar", SelfStudyStatuses.InProgress, "A1", answers: [true, null]);
        var queue = new Mock<ISelfStudyAiQueue>();

        await f.EndWith(queue.Object).Handle(new LeaveOpenSelfStudySessionsCommand(), CancellationToken.None);

        // Grammar was just ended, so it gets the usual check; Vocabulary gets a warm-up. Reading has no AI questions.
        queue.Verify(q => q.RequestCheck(SelfStudyFixture.StudentId, "Grammar", 2), Times.Once);
        queue.Verify(q => q.RequestWarmUp(SelfStudyFixture.StudentId, "Vocabulary"), Times.Once);
        queue.Verify(q => q.RequestWarmUp(It.IsAny<long>(), "Grammar"), Times.Never);
        queue.Verify(q => q.RequestWarmUp(It.IsAny<long>(), "Reading"), Times.Never);
    }

    [Fact]
    public async Task LeaveOpen_WithAiOff_AsksNothing()
    {
        var f = Bank();
        var queue = new Mock<ISelfStudyAiQueue>();

        await f.End.Handle(new LeaveOpenSelfStudySessionsCommand(), CancellationToken.None);

        queue.VerifyNoOtherCalls();
    }

    /// <summary>Moves a session's start and every answer it has to this many minutes ago.</summary>
    private static SelfStudySession LastTouched(SelfStudySession session, int minutesAgo)
    {
        session.CreatedAt = SelfStudyFixture.Now.AddMinutes(-minutesAgo);
        foreach (var item in session.Items.Where(i => i.AnsweredAt is not null))
            item.AnsweredAt = SelfStudyFixture.Now.AddMinutes(-minutesAgo);
        return session;
    }

    [Fact]
    public async Task LeaveOpen_KeepRecent_KeepsASessionAnsweredMinutesAgo()
    {
        // The Learning Hub asks with KeepRecent: a set the student walked away from a moment ago waits for "Continue".
        var f = Bank();
        var open = f.AddSession("Grammar", SelfStudyStatuses.InProgress, "A1", daysAgo: 1, answers: [true, null, null]);
        open.Items.First().AnsweredAt = SelfStudyFixture.Now.AddMinutes(-10);

        var closed = await f.End.Handle(new LeaveOpenSelfStudySessionsCommand(KeepRecent: true), CancellationToken.None);

        Assert.Equal(0, closed);
        Assert.Equal(SelfStudyStatuses.InProgress, open.Status);
        Assert.Empty(f.Ledger);
    }

    [Fact]
    public async Task LeaveOpen_KeepRecent_EndsSessionsIdleLongerThanThePolicy_CountingOnlyThoseWithAnswers()
    {
        var f = Bank();
        var idle = SelfStudyPolicy.Default.OpenSetIdleTime;
        var answered = LastTouched(f.AddSession("Grammar", SelfStudyStatuses.InProgress, "A1", answers: [true, false, null]),
            (int)idle.TotalMinutes + 1);
        var untouched = LastTouched(f.AddSession("Vocabulary", SelfStudyStatuses.InProgress, "A1", answers: [null, null]),
            (int)idle.TotalMinutes + 1);
        var recent = LastTouched(f.AddSession("Reading", SelfStudyStatuses.InProgress, "A1", answers: [true, null]),
            (int)idle.TotalMinutes - 1);

        var closed = await f.End.Handle(new LeaveOpenSelfStudySessionsCommand(KeepRecent: true), CancellationToken.None);

        Assert.Equal(2, closed);
        Assert.Equal(SelfStudyStatuses.Completed, answered.Status);
        Assert.Equal(SelfStudyStatuses.Abandoned, untouched.Status);
        Assert.Equal(SelfStudyStatuses.InProgress, recent.Status);
        Assert.Single(f.Ledger);
    }

    [Fact]
    public async Task LeaveOpen_WithoutKeepRecent_StillEndsASessionAnsweredMinutesAgo()
    {
        // The default is what the live site's old self-study home sends: walking away ends the set.
        var f = Bank();
        var open = LastTouched(f.AddSession("Grammar", SelfStudyStatuses.InProgress, "A1", answers: [true, null]), 10);

        var closed = await f.End.Handle(new LeaveOpenSelfStudySessionsCommand(), CancellationToken.None);

        Assert.Equal(1, closed);
        Assert.Equal(SelfStudyStatuses.Completed, open.Status);
    }

    [Fact]
    public async Task LeaveOpen_KeepRecent_StillAsksTheAiToPrepareEverySkill()
    {
        var f = Bank();
        LastTouched(f.AddSession("Grammar", SelfStudyStatuses.InProgress, "A1", answers: [true, null]), 10);
        var queue = new Mock<ISelfStudyAiQueue>();

        await f.EndWith(queue.Object).Handle(new LeaveOpenSelfStudySessionsCommand(KeepRecent: true), CancellationToken.None);

        // Nothing was ended, so nothing is checked; both AI skills get a warm-up, the kept Grammar set's included.
        queue.Verify(q => q.RequestCheck(It.IsAny<long>(), It.IsAny<string>(), It.IsAny<int>()), Times.Never);
        queue.Verify(q => q.RequestWarmUp(SelfStudyFixture.StudentId, "Grammar"), Times.Once);
        queue.Verify(q => q.RequestWarmUp(SelfStudyFixture.StudentId, "Vocabulary"), Times.Once);
    }

    [Fact]
    public void ReviewOnly_IsASessionWhereEveryQuestionIsReview_ButNotPractisingMistakes()
    {
        static SelfStudySession Of(string reason, params bool[] review) => new()
        {
            ReasonCode = reason,
            Items = review.Select((r, i) => new SelfStudyItem { Position = i + 1, IsReview = r }).ToList(),
        };

        Assert.True(SelfStudyViews.IsReviewOnly(Of(SelfStudyReasons.StudentChoice, true, true)));
        Assert.False(SelfStudyViews.IsReviewOnly(Of(SelfStudyReasons.StudentChoice, true, false)));
        Assert.False(SelfStudyViews.IsReviewOnly(Of(SelfStudyReasons.RetryMistakes, true, true)));
        Assert.False(SelfStudyViews.IsReviewOnly(Of(SelfStudyReasons.StudentChoice)));
    }

    [Fact]
    public async Task LeaveOpen_KeepsASessionJustStarted_AndNotAnsweredYet()
    {
        // The request can arrive just after a Start it was sent before: the new session must survive it.
        var f = Bank();
        var started = await f.Start.Handle(new StartSelfStudySessionCommand("Grammar"), CancellationToken.None);

        var closed = await f.End.Handle(new LeaveOpenSelfStudySessionsCommand(), CancellationToken.None);

        Assert.Equal(0, closed);
        Assert.Equal(SelfStudyStatuses.InProgress, f.Sessions.Single(s => s.Id == started.Id).Status);
    }
}
