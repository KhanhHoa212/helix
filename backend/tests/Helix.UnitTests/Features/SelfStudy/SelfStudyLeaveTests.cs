using Helix.Application.Contracts.Services;
using Helix.Application.Features.SelfStudy;
using Helix.Application.Features.SelfStudy.Commands;
using Helix.Domain.Entities;
using Moq;

namespace Helix.UnitTests.Features.SelfStudy;

/// <summary>
/// Walking away from a session ends it: with answers it counts as ended early, with none it is dropped and its questions are new
/// again. Nothing is left "in progress" for the student to come back to, except right after a tap on Start.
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
        // The home's request can arrive just after the Start it was sent before: the new session must survive it.
        var f = Bank();
        var started = await f.Start.Handle(new StartSelfStudySessionCommand("Grammar"), CancellationToken.None);

        var closed = await f.End.Handle(new LeaveOpenSelfStudySessionsCommand(), CancellationToken.None);

        Assert.Equal(0, closed);
        Assert.Equal(SelfStudyStatuses.InProgress, f.Sessions.Single(s => s.Id == started.Id).Status);
    }
}
