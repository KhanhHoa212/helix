using Helix.Application.Common.Exceptions;
using Helix.Application.Features.LearningCompanion;
using Helix.Application.Features.SelfStudy;
using Helix.Application.Features.SelfStudy.Commands;
using Helix.Application.Features.SelfStudy.Queries;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using ValidationException = Helix.Application.Common.Exceptions.ValidationException;

namespace Helix.UnitTests.Features.SelfStudy;

public class SelfStudySessionTests
{
    // ---- access

    [Fact]
    public async Task Start_WithoutTheTables_IsUnavailable()
    {
        var fixture = new SelfStudyFixture(schema: false);

        var error = await Assert.ThrowsAsync<ServiceUnavailableException>(() =>
            fixture.Start.Handle(new StartSelfStudySessionCommand("Grammar"), CancellationToken.None));

        Assert.Equal(SelfStudyCodes.Unavailable, error.Code);
    }

    [Theory]
    [InlineData(UserRole.Mentor, UserStatus.Active)]
    [InlineData(UserRole.Student, UserStatus.Inactive)]
    public async Task Start_IsOnlyForActiveStudents(UserRole role, UserStatus status)
    {
        var fixture = new SelfStudyFixture();
        fixture.Users[0].Role = role;
        fixture.Users[0].Status = status;

        await Assert.ThrowsAsync<ForbiddenAccessException>(() =>
            fixture.Start.Handle(new StartSelfStudySessionCommand("Grammar"), CancellationToken.None));
    }

    // ---- starting

    [Fact]
    public async Task Start_BuildsFiveApprovedQuestionsAtTheLevel_WithoutTheAnswers()
    {
        var fixture = new SelfStudyFixture();
        for (var id = 1; id <= 8; id++) fixture.AddQuestion(id, label: "Present simple");
        fixture.AddQuestion(20, area: 2); // vocabulary: not for a grammar session

        var session = await fixture.Start.Handle(new StartSelfStudySessionCommand("Grammar"), CancellationToken.None);

        Assert.Equal(("Grammar", "A1", SelfStudyStatuses.InProgress, SelfStudyReasons.StudentChoice),
            (session.Skill, session.PracticeLevel, session.Status, session.Reason));
        Assert.Equal(5, session.Items.Count);
        Assert.Equal([1, 2, 3, 4, 5], session.Items.Select(i => i.Position));
        Assert.All(session.Items, item =>
        {
            Assert.Null(item.Answer);
            Assert.Null(item.Label); // the knowledge point would be a hint before answering
            Assert.False(item.IsReview);
            Assert.Equal(SelfStudySources.Approved, item.Source);
            Assert.Equal(4, item.Options.Count);
        });
        // What is kept is a copy of the question with its key.
        var stored = Assert.Single(fixture.Sessions);
        Assert.All(stored.Items, item => Assert.Equal(["A"], SelfStudySnapshots.Question(item.SnapshotJson).CorrectKeys));
        // The usual start is one statement of its own: no transaction, no separate save.
        Assert.Equal((1, 0), (fixture.FastStarts, fixture.Saves));
    }

    [Fact]
    public async Task Start_WhenTheOneStatementWriteLoses_IsTakenAgainUnderTheLock()
    {
        var fixture = new SelfStudyFixture();
        for (var id = 1; id <= 8; id++) fixture.AddQuestion(id);
        fixture.StartWriteWins = false;

        var session = await fixture.Start.Handle(new StartSelfStudySessionCommand("Grammar"), CancellationToken.None);

        Assert.Equal((1, 1), (fixture.FastStarts, fixture.Saves));
        Assert.Equal(5, session.Items.Count);
        Assert.Single(fixture.Sessions);
    }

    [Fact]
    public async Task Start_WithASetOfThatSkillOpen_StaysUnderTheLock()
    {
        var fixture = new SelfStudyFixture();
        for (var id = 1; id <= 8; id++) fixture.AddQuestion(id);
        fixture.AddSession(answers: [true, null]);

        await fixture.Start.Handle(new StartSelfStudySessionCommand("Grammar"), CancellationToken.None);

        Assert.Equal(0, fixture.FastStarts);
    }

    [Fact]
    public async Task Start_ReturnsTheOpenSessionOfTheSkill_InsteadOfASecondOne()
    {
        var fixture = new SelfStudyFixture();
        var open = fixture.AddSession(answers: [null, null]);

        var session = await fixture.Start.Handle(new StartSelfStudySessionCommand("Grammar", Reason: "WeakestSkill"), CancellationToken.None);

        Assert.Equal(open.Id, session.Id);
        Assert.Single(fixture.Sessions);
        Assert.Equal(0, fixture.Saves);
    }

    [Fact]
    public async Task Start_WithNothingToPractise_SaysSo()
    {
        var fixture = new SelfStudyFixture();
        fixture.AddQuestion(1, area: 2);

        var error = await Assert.ThrowsAsync<ConflictException>(() =>
            fixture.Start.Handle(new StartSelfStudySessionCommand("Grammar"), CancellationToken.None));

        Assert.Equal(SelfStudyCodes.NoContent, error.Code);
        Assert.Empty(fixture.Sessions);
    }

    [Fact]
    public async Task Start_PutsTheAskedKnowledgePointFirst_AndRemembersItAsTheFocus()
    {
        var fixture = new SelfStudyFixture();
        for (var id = 1; id <= 10; id++) fixture.AddQuestion(id);
        fixture.AddQuestion(30, label: "Past simple");

        var session = await fixture.Start.Handle(
            new StartSelfStudySessionCommand("Grammar", "past SIMPLE", "WeakestSkill"), CancellationToken.None);

        Assert.Equal("WeakestSkill", session.Reason);
        Assert.Equal("Past simple", session.FocusLabel);
        Assert.Equal("Question 30?", session.Items[0].Prompt);
    }

    // A "review this topic" recommendation (slice 3.1) asks for a topic: every bank label of the topic comes first, not one label.
    [Fact]
    public async Task Start_ForATopic_PutsTheQuestionsOfAllItsLabelsFirst()
    {
        var fixture = new SelfStudyFixture();
        for (var id = 1; id <= 10; id++) fixture.AddQuestion(id, label: "Present simple");
        fixture.AddQuestion(30, label: "Past simple");
        fixture.AddQuestion(31, label: "Past continuous");

        var session = await fixture.Start.Handle(
            new StartSelfStudySessionCommand("Grammar", "grammar.past", "RecurringMistake"), CancellationToken.None);

        Assert.Equal("RecurringMistake", session.Reason);
        Assert.Equal(["Question 30?", "Question 31?"], session.Items.Take(2).Select(i => i.Prompt).Order(StringComparer.Ordinal));
        Assert.Contains(session.FocusLabel, new[] { "Past simple", "Past continuous" });
    }

    // A session nobody asked a focus for still puts the weak points first, but names no focus (the screen would claim one).
    [Fact]
    public async Task Start_WithoutAFocus_PutsTheWeakPointsFirst_ButNamesNone()
    {
        var fixture = new SelfStudyFixture();
        for (var id = 1; id <= 10; id++) fixture.AddQuestion(id);
        fixture.AddQuestion(30, label: "Past simple");
        var past = fixture.AddSession("Grammar", SelfStudyStatuses.Completed, daysAgo: 2, answers: [false, false, false, false]);
        foreach (var item in past.Items) (item.DetailLabel, item.DetailLabelKey) = ("Past simple", "pastsimple");

        var session = await fixture.Start.Handle(new StartSelfStudySessionCommand("Grammar"), CancellationToken.None);

        Assert.Equal("Question 30?", session.Items[0].Prompt);
        Assert.Null(session.FocusLabel);
    }

    [Fact]
    public async Task Start_DoesNotRepeatSeenQuestions_UntilOnlyReviewIsLeft()
    {
        var fixture = new SelfStudyFixture();
        for (var id = 1; id <= 6; id++) fixture.AddQuestion(id);

        var first = await fixture.Start.Handle(new StartSelfStudySessionCommand("Grammar"), CancellationToken.None);
        // The first session was answered and ended: its questions are met. (Unanswered ones would still be new.)
        fixture.Sessions[0].Status = SelfStudyStatuses.Completed;
        foreach (var item in fixture.Sessions[0].Items) (item.AnsweredAt, item.IsCorrect) = (SelfStudyFixture.Now, true);
        var second = await fixture.Start.Handle(new StartSelfStudySessionCommand("Grammar"), CancellationToken.None);

        var unseen = Assert.Single(second.Items, i => !i.IsReview);
        Assert.DoesNotContain(first.Items, i => i.Prompt == unseen.Prompt);
        Assert.Equal(4, second.Items.Count(i => i.IsReview));
    }

    [Fact]
    public async Task Start_AReadingSessionIsOnePassageWithAllItsQuestions()
    {
        var fixture = new SelfStudyFixture();
        fixture.AddPassage(setId: 1, stimulusId: 71, "A1", 101, 102, 103);
        fixture.AddPassage(setId: 2, stimulusId: 72, "A1", 201, 202);

        var session = await fixture.Start.Handle(new StartSelfStudySessionCommand("Reading"), CancellationToken.None);

        Assert.NotNull(session.Passage);
        var passage = session.Passage!.Title;
        var expected = passage == "Passage 71" ? new[] { "Question 101?", "Question 102?", "Question 103?" } : ["Question 201?", "Question 202?"];
        Assert.Equal(expected, session.Items.Select(i => i.Prompt));
    }

    // ---- answering

    private static async Task<(SelfStudyFixture Fixture, SelfStudySessionDto Session)> Started(int questions = 5)
    {
        var fixture = new SelfStudyFixture();
        for (var id = 1; id <= questions; id++) fixture.AddQuestion(id, label: "Articles");
        var session = await fixture.Start.Handle(new StartSelfStudySessionCommand("Grammar"), CancellationToken.None);
        return (fixture, session);
    }

    private static Task<SelfStudyAnswerResultDto> Answer(SelfStudyFixture fixture, SelfStudySessionDto session, int index, params string[] keys) =>
        fixture.Answer.Handle(new AnswerSelfStudyItemCommand(session.Id, session.Items[index].Id, keys), CancellationToken.None);

    [Fact]
    public async Task Answer_RevealsTheVerdictTheKeyAndTheExplanation()
    {
        var (fixture, session) = await Started();

        var wrong = await Answer(fixture, session, 0, "B");

        Assert.False(wrong.Item.Answer!.IsCorrect);
        Assert.Equal(["A"], wrong.Item.Answer.CorrectKeys);
        Assert.Equal(["B"], wrong.Item.Answer.SelectedKeys);
        Assert.Equal("Because.", wrong.Item.Answer.Explanation.Rationale);
        Assert.Equal("Articles", wrong.Item.Label);
        Assert.Equal((SelfStudyStatuses.InProgress, 1, 0), (wrong.Status, wrong.AnsweredCount, wrong.CorrectCount));
        Assert.Empty(fixture.Ledger);
    }

    [Fact]
    public async Task Answer_TheSameAnswerAgainReturnsTheSameResult_ADifferentOneIsRefused()
    {
        var (fixture, session) = await Started();
        await Answer(fixture, session, 0, "A");
        var saves = fixture.Saves;

        var again = await Answer(fixture, session, 0, "A");
        var error = await Assert.ThrowsAsync<ConflictException>(() => Answer(fixture, session, 0, "B"));

        Assert.True(again.Item.Answer!.IsCorrect);
        Assert.Equal(1, again.CorrectCount);
        Assert.Equal(saves, fixture.Saves);
        Assert.Equal(SelfStudyCodes.AlreadyAnswered, error.Code);
    }

    [Theory]
    [InlineData("E")]
    [InlineData("A,A")]
    [InlineData("A,B")] // a single-choice question
    public async Task Answer_RefusesKeysThatAreNotAnAnswer(string keys)
    {
        var (fixture, session) = await Started();

        await Assert.ThrowsAsync<ValidationException>(() => Answer(fixture, session, 0, keys.Split(',')));
    }

    [Theory]
    [InlineData("A,C", true)]
    [InlineData("C,A", true)]
    [InlineData("A", false)]
    [InlineData("A,B,C", false)]
    public async Task Answer_AMultipleChoiceQuestionNeedsExactlyTheRightSet(string keys, bool correct)
    {
        var fixture = new SelfStudyFixture();
        fixture.AddQuestion(1, type: "MultipleChoice", correct: "AC");
        var session = await fixture.Start.Handle(new StartSelfStudySessionCommand("Grammar"), CancellationToken.None);

        var result = await Answer(fixture, session, 0, keys.Split(','));

        Assert.Equal(correct, result.Item.Answer!.IsCorrect);
    }

    [Fact]
    public async Task Answer_TheLastOneFinishesTheSession_AndAddsOneEvidenceRow()
    {
        var (fixture, session) = await Started();

        SelfStudyAnswerResultDto last = null!;
        for (var i = 0; i < session.Items.Count; i++) last = await Answer(fixture, session, i, i < 4 ? "A" : "B");

        Assert.Equal((SelfStudyStatuses.Completed, 5, 4), (last.Status, last.AnsweredCount, last.CorrectCount));
        Assert.Equal(SelfStudyFixture.Now, last.EndedAt);
        var row = Assert.Single(fixture.Ledger);
        Assert.Equal((EvidenceSources.SelfStudy, "Grammar", nameof(EvidenceFinality.Provisional), 0.8m, 0.4m),
            (row.Source, row.Skill, row.Finality, row.ScoreRatio!.Value, row.Weight));
        Assert.Null(row.CefrBand);

        // Sending the last answer again changes nothing.
        await Answer(fixture, session, 4, "B");
        Assert.Single(fixture.Ledger);
    }

    [Fact]
    public async Task Answer_AnAnswerThatDoesNotEndTheSet_IsOneStatementAndNeedsNoTransaction()
    {
        var (fixture, session) = await Started();
        var savesAfterStart = fixture.Saves;

        await Answer(fixture, session, 0, "A");
        await Answer(fixture, session, 1, "B");

        Assert.Equal(2, fixture.FastAnswers);
        Assert.Equal(savesAfterStart, fixture.Saves);
    }

    [Fact]
    public async Task Answer_TheOneThatEndsTheSet_IsTakenUnderTheLockWithASave()
    {
        var (fixture, session) = await Started();
        for (var i = 0; i < session.Items.Count - 1; i++) await Answer(fixture, session, i, "A");
        var fast = fixture.FastAnswers;
        var saves = fixture.Saves;

        await Answer(fixture, session, session.Items.Count - 1, "A");

        Assert.Equal(fast, fixture.FastAnswers);
        Assert.True(fixture.Saves > saves);
    }

    [Fact]
    public async Task Answer_WhenAnotherWriterWasFirst_IsTakenAgainUnderTheLockAndStillCounts()
    {
        var (fixture, session) = await Started();
        fixture.AnswerWriteWins = false;
        var saves = fixture.Saves;

        var result = await Answer(fixture, session, 0, "A");

        Assert.Equal(1, fixture.FastAnswers);
        Assert.Equal(saves + 1, fixture.Saves);
        Assert.True(result.Item.Answer!.IsCorrect);
        Assert.Equal((1, 1), (result.AnsweredCount, result.CorrectCount));
    }

    [Fact]
    public async Task Answer_AnotherStudentsSessionIsNotFound()
    {
        var (fixture, session) = await Started();
        fixture.SignedIn = SelfStudyFixture.OtherStudentId;

        await Assert.ThrowsAsync<NotFoundException>(() => Answer(fixture, session, 0, "A"));
        await Assert.ThrowsAsync<NotFoundException>(() =>
            fixture.Queries.Handle(new GetSelfStudySessionQuery(session.Id), CancellationToken.None));
    }

    // ---- ending

    [Fact]
    public async Task Complete_Early_CountsWhatWasAnswered()
    {
        var (fixture, session) = await Started();
        for (var i = 0; i < 3; i++) await Answer(fixture, session, i, "A");

        var done = await fixture.End.Handle(new CompleteSelfStudySessionCommand(session.Id), CancellationToken.None);

        Assert.Equal(SelfStudyStatuses.Completed, done.Status);
        Assert.Equal(1m, Assert.Single(fixture.Ledger).ScoreRatio);

        var closed = await Assert.ThrowsAsync<ConflictException>(() => Answer(fixture, session, 4, "A"));
        Assert.Equal(SelfStudyCodes.SessionClosed, closed.Code);
        await Assert.ThrowsAsync<ConflictException>(() =>
            fixture.End.Handle(new AbandonSelfStudySessionCommand(session.Id), CancellationToken.None));
    }

    [Fact]
    public async Task Complete_WithNothingAnswered_JustLeaves()
    {
        var (fixture, session) = await Started();

        var left = await fixture.End.Handle(new CompleteSelfStudySessionCommand(session.Id), CancellationToken.None);

        Assert.Equal(SelfStudyStatuses.Abandoned, left.Status);
        Assert.Empty(fixture.Ledger);
    }

    [Fact]
    public async Task Abandon_CountsNothing_AndCanBeSentTwice()
    {
        var (fixture, session) = await Started();
        for (var i = 0; i < 4; i++) await Answer(fixture, session, i, "A");

        await fixture.End.Handle(new AbandonSelfStudySessionCommand(session.Id), CancellationToken.None);
        var saves = fixture.Saves;
        var again = await fixture.End.Handle(new AbandonSelfStudySessionCommand(session.Id), CancellationToken.None);

        Assert.Equal(SelfStudyStatuses.Abandoned, again.Status);
        Assert.Equal(saves, fixture.Saves);
        Assert.Empty(fixture.Ledger);
    }

    // ---- history

    [Fact]
    public async Task History_ListsOnlyTheStudentsFinishedSessions_NewestFirst_ByPage()
    {
        var fixture = new SelfStudyFixture();
        var older = fixture.AddSession(status: SelfStudyStatuses.Completed, daysAgo: 3, answers: [true, false]);
        var newer = fixture.AddSession(status: SelfStudyStatuses.Completed, daysAgo: 1, answers: [true, null]);
        fixture.AddSession(status: SelfStudyStatuses.Abandoned, answers: [null]);
        fixture.AddSession(status: SelfStudyStatuses.Completed, student: SelfStudyFixture.OtherStudentId, answers: [true]);

        var first = await fixture.Queries.Handle(new GetSelfStudyHistoryQuery(1, 1), CancellationToken.None);
        var second = await fixture.Queries.Handle(new GetSelfStudyHistoryQuery(2, 1), CancellationToken.None);

        Assert.Equal(2, first.TotalCount);
        Assert.Equal(newer.Id, Assert.Single(first.Items).Id);
        Assert.Equal((1, 1), (first.Items[0].AnsweredCount, first.Items[0].CorrectCount));
        Assert.Equal(older.Id, Assert.Single(second.Items).Id);
    }

    [Theory]
    [InlineData(0, 10)]
    [InlineData(1, 0)]
    [InlineData(1, 101)]
    public void History_ValidatesThePage(int page, int size) =>
        Assert.False(new GetSelfStudyHistoryQueryValidator().Validate(new GetSelfStudyHistoryQuery(page, size)).IsValid);

    // ---- reporting

    [Fact]
    public async Task Report_IsForAnAnsweredQuestion_OncePerQuestion()
    {
        var (fixture, session) = await Started();
        var item = session.Items[0];
        Task Send() => fixture.Report.Handle(new ReportSelfStudyQuestionCommand(item.Id, "WrongAnswer", "  B is right  "), CancellationToken.None);

        var early = await Assert.ThrowsAsync<ConflictException>(Send);
        await Answer(fixture, session, 0, "A");
        await Send();
        var twice = await Assert.ThrowsAsync<ConflictException>(Send);

        Assert.Equal(SelfStudyCodes.NotAnswered, early.Code);
        Assert.Equal(SelfStudyCodes.AlreadyReported, twice.Code);
        var report = Assert.Single(fixture.Reports);
        Assert.Equal(("WrongAnswer", "B is right", SelfStudyReportStatuses.Open), (report.Reason, report.Note, report.Status));
        var reloaded = await fixture.Queries.Handle(new GetSelfStudySessionQuery(session.Id), CancellationToken.None);
        Assert.True(reloaded.Items[0].Reported);
    }

    [Fact]
    public async Task Report_StopsAtTheDailyLimit_CountedByVietnamDay()
    {
        var fixture = new SelfStudyFixture();
        var session = fixture.AddSession(status: SelfStudyStatuses.Completed, answers: [true]);
        // 2026-11-27 05:00 UTC is 12:00 in Vietnam, so the day started at 17:00 UTC on the 26th.
        fixture.Reports.AddRange(Enumerable.Range(1, 10).Select(i => new SelfStudyQuestionReport
        {
            StudentId = SelfStudyFixture.StudentId, QuestionVersionId = 7000 + i, CreatedAt = new(2026, 11, 26, 17, 30, 0, TimeSpan.Zero),
        }));

        var error = await Assert.ThrowsAsync<ConflictException>(() => fixture.Report.Handle(
            new ReportSelfStudyQuestionCommand(session.Items.First().Id, "Typo"), CancellationToken.None));
        Assert.Equal(SelfStudyCodes.ReportLimit, error.Code);

        // The same ten from the day before do not count.
        foreach (var old in fixture.Reports) old.CreatedAt = new(2026, 11, 26, 16, 30, 0, TimeSpan.Zero);
        await fixture.Report.Handle(new ReportSelfStudyQuestionCommand(session.Items.First().Id, "Typo"), CancellationToken.None);
    }

    [Theory]
    [InlineData("Rude", null)]
    [InlineData("Typo", 501)]
    public void Report_ValidatesTheReasonAndTheNote(string reason, int? noteLength)
    {
        var command = new ReportSelfStudyQuestionCommand(1, reason, noteLength is { } n ? new string('x', n) : null);

        Assert.False(new ReportSelfStudyQuestionCommandValidator().Validate(command).IsValid);
    }
}
