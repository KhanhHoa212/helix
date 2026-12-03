using Helix.Application.Features.SelfStudy;
using Helix.Application.Features.SelfStudy.Ai;
using Helix.Application.Features.SelfStudy.Commands;
using Helix.Domain.Entities;

namespace Helix.UnitTests.Features.SelfStudy;

/// <summary>
/// One session never shows the same question twice in other words, and a question just answered wrong does not come straight back.
/// The examples are the pairs student 27 met on 3 December.
/// </summary>
public class SelfStudyNearDuplicateTests
{
    private static QuestionSnapshot Q(string prompt, string answer, params string[] others) => new(prompt, "", "SingleChoice", "A1",
        [new("A", answer), .. others.Select((o, i) => new SnapshotOption(((char)('B' + i)).ToString(), o))], ["A"],
        new SnapshotExplanation("Why.", null, null));

    [Theory]
    [InlineData("My father is a doctor. ___ works in a hospital.", "He", "My father is a doctor. ___ works at the hospital.", "He")]
    [InlineData("My brother and I are happy. ___ are at the park.", "We", "My sister and I are happy. ___ are at the park.", "We")]
    [InlineData("My sister is very ___ because she always shares her toys with me.", "kind",
        "My sister is very ___ because she always helps me with my homework.", "kind")]
    public void Near_TheSameQuestionInOtherWords(string a, string answerA, string b, string answerB) =>
        Assert.True(SelfStudyNearDuplicates.Near(Q(a, answerA, "x", "y", "z"), Q(b, answerB, "x", "y", "z")));

    [Fact]
    public void Near_TheSameTemplateAskingAboutAnotherWord_IsADifferentQuestion()
    {
        Assert.False(SelfStudyNearDuplicates.Near(Q("The opposite of 'cheap' is ___.", "expensive", "small", "old"),
            Q("The opposite of 'early' is ___.", "late", "fast", "new")));
        Assert.False(SelfStudyNearDuplicates.Near(Q("Choose the word closest in meaning to 'scarce'.", "rare", "huge", "cheap"),
            Q("Choose the word closest in meaning to 'ubiquitous'.", "everywhere", "tiny", "silent")));
    }

    [Fact]
    public void Near_TwoQuestionsOfOnePoint_AreDifferent()
    {
        Assert.False(SelfStudyNearDuplicates.Near(Q("These are my pens. ___ are blue.", "They", "We", "He", "It"),
            Q("The children are hungry. ___ are eating bread.", "They", "We", "He", "It")));
        // The same instruction, different sentences to choose from.
        Assert.False(SelfStudyNearDuplicates.Near(Q("Choose the correct sentence.", "She goes to school.", "She go to school."),
            Q("Choose the correct sentence.", "They are happy.", "They is happy.")));
    }

    private static PickedQuestion P(long id) => new(new BankQuestion(id, id + 100, "A1", null, null, false), false);

    [Fact]
    public void Spread_SwapsTheSecondOfTwoNearQuestions_ForABackup_AndKeepsItWithoutOne()
    {
        var texts = new Dictionary<long, QuestionSnapshot>
        {
            [1] = Q("My father is a doctor. ___ works in a hospital.", "He", "She"),
            [2] = Q("Look at those birds! ___ are very big.", "They", "We"),
            [3] = Q("My father is a doctor. ___ works at the hospital.", "He", "She"),
            [4] = Q("I have a new bag. ___ color is blue.", "Its", "His"),
        };
        var picked = new[] { P(1), P(2), P(3) };

        Assert.Equal([1L, 2L, 4L], SelfStudyNearDuplicates.Spread(picked, [P(1), P(2), P(3), P(4)], texts)
            .Select(p => p.Question.VersionId));
        Assert.Equal([1L, 2L, 3L], SelfStudyNearDuplicates.Spread(picked, [], texts).Select(p => p.Question.VersionId));
    }

    private static AiCandidate Candidate(long number, string prompt, string answer, params string[] others) => new()
    {
        Number = number, Skill = "Grammar", Level = "A1", Prompt = prompt,
        Options = [new("A", answer), .. others.Select((o, i) => new AiOption(((char)('B' + i)).ToString(), o))], CorrectKey = "A",
        Label = "Pronouns", RationaleVi = "Vì.", CommonMistakeVi = "",
    };

    [Fact]
    public void AiGate_RejectsANearCopyOfTheBank_AndOfTheJob_ThatTheCatalogRuleLetsThrough()
    {
        var bank = new List<KnownQuestion> { new("My father is a doctor. ___ works at the hospital.", ["He", "She", "It", "They"], "he") };
        var copy = Candidate(1, "My father is a doctor. ___ works in a hospital.", "He", "She", "It", "They");
        var fresh = Candidate(2, "The opposite of 'cheap' is ___.", "expensive", "small", "old", "new");
        var twin = Candidate(3, "The opposite of 'cheap' is ____ .", "expensive", "small", "old", "young");
        var other = Candidate(4, "The opposite of 'early' is ___.", "late", "fast", "slow", "new");

        SelfStudyAiGate.RejectNearCopies([copy, fresh, twin, other], bank);

        Assert.Equal((false, true, false, true), (copy.Passed, fresh.Passed, twin.Passed, other.Passed));
    }

    // ---- review of a question answered wrong waits a day

    private static SelfStudyFixture AnsweredWrong(TimeSpan ago)
    {
        var f = new SelfStudyFixture();
        for (var id = 1; id <= 20; id++) f.AddQuestion(id);
        var session = new SelfStudySession
        {
            Id = 900, StudentId = SelfStudyFixture.StudentId, Skill = "Grammar", PracticeLevel = "A1",
            Status = SelfStudyStatuses.Completed, ReasonCode = SelfStudyReasons.StudentChoice, QuestionCount = 1,
            CreatedAt = SelfStudyFixture.Now - ago, EndedAt = SelfStudyFixture.Now - ago,
        };
        session.Items.Add(new SelfStudyItem
        {
            Id = 9001, Session = session, SessionId = 900, Position = 1, QuestionVersionId = 1, FamilyId = 2001,
            Source = SelfStudySources.Approved, IsCorrect = false, AnsweredAt = SelfStudyFixture.Now - ago, SnapshotJson = "{}",
        });
        f.Sessions.Add(session);
        f.Items.AddRange(session.Items);
        return f;
    }

    [Fact]
    public async Task Start_AQuestionAnsweredWrongAnHourAgo_IsNotReviewedYet()
    {
        var f = AnsweredWrong(TimeSpan.FromHours(1));

        var started = await f.Start.Handle(new StartSelfStudySessionCommand("Grammar", QuestionCount: 10), CancellationToken.None);

        Assert.DoesNotContain(f.Sessions.Single(s => s.Id == started.Id).Items, i => i.FamilyId == 2001);
    }

    [Fact]
    public async Task Start_AQuestionAnsweredWrongTwoDaysAgo_IsReviewed()
    {
        var f = AnsweredWrong(TimeSpan.FromDays(2));

        var started = await f.Start.Handle(new StartSelfStudySessionCommand("Grammar", QuestionCount: 10), CancellationToken.None);

        var review = Assert.Single(f.Sessions.Single(s => s.Id == started.Id).Items, i => i.IsReview);
        Assert.Equal(2001, review.FamilyId);
    }
}
