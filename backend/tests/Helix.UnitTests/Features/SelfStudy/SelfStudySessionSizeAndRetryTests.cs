using FluentValidation.TestHelper;
using Helix.Application.Common.Exceptions;
using Helix.Application.Features.SelfStudy;
using Helix.Application.Features.SelfStudy.Commands;

namespace Helix.UnitTests.Features.SelfStudy;

/// <summary>Choosing how many questions, the notice when new ones run short, practising mistakes again, and what a result says.</summary>
public class SelfStudySessionSizeAndRetryTests
{
    private static readonly DateTimeOffset Day = new(2026, 11, 1, 3, 0, 0, TimeSpan.Zero);

    // ---- the session size

    [Theory]
    [InlineData(5, true)]
    [InlineData(10, true)]
    [InlineData(20, true)]
    [InlineData(null, true)]
    [InlineData(7, false)]
    [InlineData(25, false)]
    public void Validator_AcceptsOnlyTheOfferedSizes(int? count, bool valid)
    {
        var result = new StartSelfStudySessionCommandValidator().TestValidate(new StartSelfStudySessionCommand("Grammar", QuestionCount: count));

        Assert.Equal(valid, result.IsValid);
    }

    [Fact]
    public async Task Start_GivesTheChosenNumberOfQuestions()
    {
        var fixture = new SelfStudyFixture();
        for (var id = 1; id <= 12; id++) fixture.AddQuestion(id);

        var session = await fixture.Start.Handle(new StartSelfStudySessionCommand("Grammar", QuestionCount: 10), CancellationToken.None);

        Assert.Equal(10, session.Items.Count);
        Assert.Null(session.Notice);
    }

    [Fact]
    public async Task Start_WithFewerNewQuestionsThanChosen_SaysHowManyAreNew()
    {
        var fixture = new SelfStudyFixture();
        for (var id = 1; id <= 3; id++) fixture.AddQuestion(id);
        fixture.AddQuestion(9, cefr: "PreA1");

        var session = await fixture.Start.Handle(new StartSelfStudySessionCommand("Grammar", QuestionCount: 10), CancellationToken.None);

        Assert.Equal(4, session.Items.Count);
        Assert.Equal(SelfStudyNotices.FewNewQuestions, session.Notice);
        Assert.Equal(3, session.NewQuestionCount);
    }

    [Fact]
    public async Task Start_ReadingIgnoresTheSize()
    {
        var fixture = new SelfStudyFixture();
        fixture.AddPassage(50, 60, "A1", 51, 52, 53);

        var session = await fixture.Start.Handle(new StartSelfStudySessionCommand("Reading", QuestionCount: 20), CancellationToken.None);

        Assert.Equal(3, session.Items.Count);
        Assert.Null(session.Notice);
    }

    // ---- practising mistakes again

    [Fact]
    public async Task Retry_GivesOnlyTheWrongAnswers_AllAsReview()
    {
        var fixture = new SelfStudyFixture();
        var done = fixture.AddSession(status: SelfStudyStatuses.Completed, answers: [true, false, null, false]);

        var retry = await fixture.Start.Handle(new StartSelfStudySessionCommand(RetryOfSessionId: done.Id), CancellationToken.None);

        Assert.Equal(2, retry.Items.Count);
        Assert.All(retry.Items, item => Assert.True(item.IsReview));
        Assert.Equal(SelfStudyReasons.RetryMistakes, retry.Reason);
        var stored = fixture.Sessions.Single(s => s.Id == retry.Id);
        Assert.Equal(done.Items.Where(i => i.IsCorrect == false).Select(i => i.QuestionVersionId),
            stored.Items.Select(i => i.QuestionVersionId));
        // Nothing of it can count: every item is review.
        Assert.All(stored.Items, item => Assert.True(item.IsReview));
    }

    [Fact]
    public async Task Retry_RefusesAnOpenSession_ASessionWithNoMistakes_AndAnotherStudentsSession()
    {
        var fixture = new SelfStudyFixture();
        var open = fixture.AddSession(answers: [false, null]);
        var perfect = fixture.AddSession(skill: "Vocabulary", status: SelfStudyStatuses.Completed, answers: [true, true]);
        var others = fixture.AddSession(skill: "Vocabulary", status: SelfStudyStatuses.Completed, student: SelfStudyFixture.OtherStudentId,
            answers: [false]);

        Assert.Equal(SelfStudyCodes.SessionClosed, (await Assert.ThrowsAsync<ConflictException>(() =>
            fixture.Start.Handle(new StartSelfStudySessionCommand(RetryOfSessionId: open.Id), CancellationToken.None))).Code);
        Assert.Equal(SelfStudyCodes.NothingToRetry, (await Assert.ThrowsAsync<ConflictException>(() =>
            fixture.Start.Handle(new StartSelfStudySessionCommand(RetryOfSessionId: perfect.Id), CancellationToken.None))).Code);
        await Assert.ThrowsAsync<NotFoundException>(() =>
            fixture.Start.Handle(new StartSelfStudySessionCommand(RetryOfSessionId: others.Id), CancellationToken.None));
    }

    [Fact]
    public async Task Retry_ReturnsTheOpenSessionOfTheSkill_InsteadOfASecondOne()
    {
        var fixture = new SelfStudyFixture();
        var done = fixture.AddSession(status: SelfStudyStatuses.Completed, daysAgo: 1, answers: [false]);
        var open = fixture.AddSession(answers: [null]);

        var result = await fixture.Start.Handle(new StartSelfStudySessionCommand(RetryOfSessionId: done.Id), CancellationToken.None);

        Assert.Equal(open.Id, result.Id);
    }

    // ---- what a result says

    [Fact]
    public void Outcome_CountsOnlyWithEnoughFirstTimeApprovedAnswers_AndGroupsByKnowledgePoint()
    {
        var fixture = new SelfStudyFixture();
        var counted = fixture.AddSession(status: SelfStudyStatuses.Completed, answers: [true, true, false]);
        counted.Items.ToList()[2].DetailLabel = "Plurals";
        counted.Items.ToList()[2].DetailLabelKey = "plurals";
        var review = fixture.AddSession(status: SelfStudyStatuses.Completed, answers: [true, true, true]);
        foreach (var item in review.Items) item.IsReview = true;

        var outcome = SelfStudyViews.Outcome(counted, null)!;

        Assert.True(outcome.Counted);
        Assert.Equal((3, 2), (outcome.ScoredCount, outcome.ScoredCorrect));
        Assert.Equal(new SelfStudyLabelResultDto("Plurals", 0, 1), Assert.Single(outcome.Labels));
        Assert.False(SelfStudyViews.Outcome(review, null)!.Counted);
        Assert.Null(SelfStudyViews.Outcome(fixture.AddSession(answers: [null]), null));
    }

    private static PracticedSession Done(string level, int correct, int daysAgo = 1) => new(level, 5, correct, Day.AddDays(-daysAgo));

    [Fact]
    public void Progress_NeedsTwoGoodSessions_OrOneAfterAGoodOne()
    {
        Assert.Equal(("A1", "A2", 2), SelfStudyLevels.Progress(null, null, []));
        Assert.Equal(("A1", "A2", 1), SelfStudyLevels.Progress(null, null, [Done("A1", 4)]));
        Assert.Equal(("A1", "A2", 2), SelfStudyLevels.Progress(null, null, [Done("A1", 3)]));
    }

    [Fact]
    public void Progress_AfterMovingUp_StartsCountingAgain_AndStopsOneLevelAboveTheStart()
    {
        // Two good A1 sessions moved practice to A2, which is as high as self-study goes from A1.
        Assert.Equal(("A2", (string?)null, 0), SelfStudyLevels.Progress(null, null, [Done("A1", 5), Done("A1", 4, daysAgo: 2)]));
        Assert.Equal(("C2", (string?)null, 0), SelfStudyLevels.Progress("C2", null, []));
        Assert.Equal(("B1", "B2", 2), SelfStudyLevels.Progress("B1", null, []));
    }
}
