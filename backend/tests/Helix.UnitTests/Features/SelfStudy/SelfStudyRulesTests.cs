using Helix.Application.Features.LearningCompanion;
using Helix.Application.Features.SelfStudy;
using Helix.Domain.Entities;

namespace Helix.UnitTests.Features.SelfStudy;

/// <summary>The pure rules of self-study: which level, which questions, what counts.</summary>
public class SelfStudyRulesTests
{
    private static readonly DateTimeOffset Day = new(2026, 11, 1, 3, 0, 0, TimeSpan.Zero);

    // ---- the practice level

    private static PracticedSession Done(string level, int correct, int scored = 5, int daysAgo = 1) =>
        new(level, scored, correct, Day.AddDays(-daysAgo));

    [Theory]
    [InlineData(null, "A1")]
    [InlineData("B1", "B1")]
    [InlineData("PreA1", "PreA1")]
    [InlineData("nonsense", "A1")]
    public void Practice_StartsAtTheMeasuredLevel_OrA1(string? measured, string expected) =>
        Assert.Equal(expected, SelfStudyLevels.Practice(measured, null, []));

    [Fact]
    public void Practice_TwoEasySessionsInARow_MoveOneLevelUp() =>
        Assert.Equal("B1", SelfStudyLevels.Practice("A2", null, [Done("A2", 4), Done("A2", 5, daysAgo: 2)]));

    [Fact]
    public void Practice_TwoHardSessionsInARow_MoveOneLevelDown() =>
        Assert.Equal("A1", SelfStudyLevels.Practice("A2", null, [Done("A2", 2), Done("A2", 0, daysAgo: 2)]));

    [Theory]
    [InlineData(4, 3)] // one easy, one middling
    [InlineData(5, 1)] // one easy, one hard
    [InlineData(3, 3)] // both middling
    public void Practice_OtherwiseStaysAtTheLevelOfTheLastSession(int newer, int older) =>
        Assert.Equal("A2", SelfStudyLevels.Practice("A2", null, [Done("A2", newer), Done("A2", older, daysAgo: 2)]));

    [Fact]
    public void Practice_OneSessionAlone_ChangesNothing() =>
        Assert.Equal("A2", SelfStudyLevels.Practice("A2", null, [Done("A2", 5)]));

    [Fact]
    public void Practice_TwoSessionsAtDifferentLevels_DoNotMoveAgain() =>
        // Just moved up to B1 and did well once: one more good session at B1 is needed before anything else.
        Assert.Equal("B1", SelfStudyLevels.Practice("A2", null, [Done("B1", 5), Done("A2", 5, daysAgo: 2)]));

    [Fact]
    public void Practice_NeverMovesMoreThanOneLevelFromTheMeasuredOne()
    {
        Assert.Equal("B1", SelfStudyLevels.Practice("A2", null, [Done("B1", 5), Done("B1", 5, daysAgo: 2)]));
        Assert.Equal("A1", SelfStudyLevels.Practice("A2", null, [Done("A1", 0), Done("A1", 0, daysAgo: 2)]));
    }

    [Fact]
    public void Practice_ANewMeasurement_StartsAgainFromIt() =>
        // The sessions are from before the placement, so they say nothing about the new level.
        Assert.Equal("B2", SelfStudyLevels.Practice("B2", Day, [Done("A2", 5), Done("A2", 5, daysAgo: 2)]));

    [Fact]
    public void Practice_SessionsWithTooFewCountedAnswers_AreSkipped() =>
        Assert.Equal("B1", SelfStudyLevels.Practice("A2", null,
            [Done("A2", 0, scored: 2), Done("A2", 3, scored: 3, daysAgo: 2), Done("A2", 4, daysAgo: 3)]));

    [Theory]
    [InlineData(new[] { "A2", "A2", "B1" }, "A2")]
    [InlineData(new[] { "A2", "B1" }, "B1")] // a tie goes to the higher level
    [InlineData(new[] { "?", "A1" }, "A1")]
    [InlineData(new string[0], null)]
    public void PassageLevel_IsTheMostCommonQuestionLevel(string[] levels, string? expected) =>
        Assert.Equal(expected, SelfStudyLevels.OfPassage(levels));

    [Fact]
    public void LowerAndHigher_StopAtTheEnds()
    {
        Assert.Null(SelfStudyLevels.Lower("PreA1"));
        Assert.Null(SelfStudyLevels.Higher("C2"));
        Assert.Equal("A1", SelfStudyLevels.Lower("A2"));
        Assert.Equal("B1", SelfStudyLevels.Higher("A2"));
    }

    // ---- choosing questions

    private static BankQuestion Q(long id, string cefr = "A2", string? label = null, long? family = null) =>
        new(id, family ?? id, cefr, label, label);

    private static readonly Dictionary<long, DateTimeOffset> NothingSeen = [];
    private static readonly HashSet<string> NoWeakness = [];

    [Fact]
    public void Questions_PutsUnseenWeakPointsFirst_ThenTheLevel_ThenOneLower_ThenTheOldestReview()
    {
        var bank = new[] { Q(1, "A2"), Q(2, "A2", "tense"), Q(3, "A1"), Q(4, "A2"), Q(5, "B1"), Q(6, "A2"), Q(7, "A2") };
        var seen = new Dictionary<long, DateTimeOffset> { [6] = Day, [7] = Day.AddDays(-9) };

        var picked = SelfStudySelector.Questions(bank, seen, "A2", new HashSet<string> { "tense" }, seed: 7, count: 6);

        Assert.Equal(2, picked[0].Question.VersionId);
        Assert.Equal([1L, 3L, 4L], picked.Skip(1).Take(3).Select(p => p.Question.VersionId).Order());
        // Nothing new is left at A2 or A1: the new B1 question comes before older review, then review seen longest ago first.
        Assert.Equal([5L, 7L], picked.Skip(4).Select(p => p.Question.VersionId));
        Assert.Equal([false, false, false, false, false, true], picked.Select(p => p.IsReview));
    }

    [Fact]
    public void Questions_ReviewOnlyWhatWasLastAnsweredWrong_AndOnlyALittle()
    {
        var bank = Enumerable.Range(1, 30).Select(i => Q(i, "A2")).ToArray();
        var seen = Enumerable.Range(1, 10).ToDictionary(i => (long)i, i => Day.AddDays(-i));
        var wrong = new HashSet<long> { 3, 4, 5 };

        var ten = SelfStudySelector.Questions(bank, seen, "A2", NoWeakness, seed: 7, count: 10, lastWrong: wrong);
        var five = SelfStudySelector.Questions(bank, seen, "A2", NoWeakness, seed: 7, count: 5, lastWrong: wrong);

        // 10 % of 10 is one review, and it is one the student got wrong; a session of 5 has none.
        var review = Assert.Single(ten, p => p.IsReview);
        Assert.Contains(review.Question.VersionId, wrong);
        Assert.Equal(9, ten.Count(p => !p.IsReview));
        Assert.DoesNotContain(five, p => p.IsReview);
    }

    [Fact]
    public void Questions_WithTheLevelAndTheOneBelowUsedUp_TakeAFewHarderOnes_BeforeOldReview()
    {
        // As a student who has done every A2 and A1 question: 20 B2 questions are new, 10 A2 ones were seen.
        var bank = Enumerable.Range(1, 10).Select(i => Q(i, "A2")).Concat(Enumerable.Range(21, 10).Select(i => Q(i, "A1")))
            .Concat(Enumerable.Range(101, 20).Select(i => Q(i, "B1"))).ToArray();
        var seen = Enumerable.Range(1, 30).ToDictionary(i => (long)i, i => Day.AddDays(-i));

        var picked = SelfStudySelector.Questions(bank, seen, "A2", NoWeakness, seed: 7, count: 10);

        Assert.Equal(3, picked.Count(p => p.Question.Cefr == "B1" && !p.IsReview)); // 30 % of 10
        Assert.Equal(7, picked.Count(p => p.IsReview));
        Assert.All(picked.Take(3), p => Assert.Equal("B1", p.Question.Cefr));
    }

    [Fact]
    public void Questions_WithNothingAnsweredWrong_HaveNoReviewWhileThereIsSomethingNew()
    {
        var bank = Enumerable.Range(1, 30).Select(i => Q(i, "A2")).ToArray();
        var seen = Enumerable.Range(1, 10).ToDictionary(i => (long)i, i => Day.AddDays(-i));

        var picked = SelfStudySelector.Questions(bank, seen, "A2", NoWeakness, seed: 7, count: 20, lastWrong: new HashSet<long>());

        Assert.DoesNotContain(picked, p => p.IsReview);
    }

    [Fact]
    public void Questions_GivesOneQuestionPerFamily_AndNoMoreThanAsked()
    {
        var bank = Enumerable.Range(1, 20).Select(i => Q(i, family: i <= 6 ? 100 : i)).ToArray();

        var picked = SelfStudySelector.Questions(bank, NothingSeen, "A2", NoWeakness, seed: 1, count: 5);

        Assert.Equal(5, picked.Count);
        Assert.Equal(5, picked.Select(p => p.Question.FamilyId).Distinct().Count());
    }

    [Fact]
    public void Questions_TheSameSeedGivesTheSameSet_AndAnotherSeedAnotherOrder()
    {
        var bank = Enumerable.Range(1, 40).Select(i => Q(i)).ToArray();
        long[] Pick(long seed) => SelfStudySelector.Questions(bank, NothingSeen, "A2", NoWeakness, seed, 5)
            .Select(p => p.Question.VersionId).ToArray();

        Assert.Equal(Pick(42), Pick(42));
        Assert.NotEqual(Pick(42), Pick(43));
    }

    [Fact]
    public void Questions_UsesTheLevelAbove_OnlyWhenNothingElseExists()
    {
        var bank = new[] { Q(1, "B1"), Q(2, "C2") };

        var picked = SelfStudySelector.Questions(bank, NothingSeen, "A2", NoWeakness, seed: 1, count: 5);

        Assert.Equal(1, Assert.Single(picked).Question.VersionId);
        Assert.Empty(SelfStudySelector.Questions([Q(2, "C2")], NothingSeen, "A2", NoWeakness, seed: 1, count: 5));
        Assert.Empty(SelfStudySelector.Questions([], NothingSeen, "A2", NoWeakness, seed: 1, count: 5));
    }

    private static BankPassage Passage(long id, params BankQuestion[] questions) => new(id, id * 10, questions);

    [Fact]
    public void Passage_PrefersAnUnseenOneAtTheLevelWithAWeakPoint()
    {
        var bank = new[] { Passage(1, Q(11), Q(12)), Passage(2, Q(21), Q(22, label: "inference")), Passage(3, Q(31, "A1")) };

        var picked = SelfStudySelector.Passage(bank, NothingSeen, "A2", new HashSet<string> { "inference" }, seed: 3);

        Assert.Equal(2, picked!.Passage.SetId);
        Assert.False(picked.IsReview);
    }

    [Fact]
    public void Passage_FallsBackToOneLevelLower_ThenToTheOldestSeen_ThenToTheLevelAbove()
    {
        var bank = new[] { Passage(1, Q(11)), Passage(2, Q(21)), Passage(3, Q(31, "A1")), Passage(4, Q(41, "B1")) };

        Assert.Equal(3, SelfStudySelector.Passage(bank, new Dictionary<long, DateTimeOffset> { [11] = Day, [21] = Day }, "A2", NoWeakness, 1)!.Passage.SetId);

        var allSeen = new Dictionary<long, DateTimeOffset> { [11] = Day, [21] = Day.AddDays(-3), [31] = Day.AddDays(-30) };
        var review = SelfStudySelector.Passage(bank, allSeen, "A2", NoWeakness, 1)!;
        Assert.Equal(2, review.Passage.SetId); // the level first, then the one seen longest ago
        Assert.True(review.IsReview);

        Assert.Equal(4, SelfStudySelector.Passage([Passage(4, Q(41, "B1"))], NothingSeen, "A2", NoWeakness, 1)!.Passage.SetId);
        Assert.Null(SelfStudySelector.Passage([], NothingSeen, "A2", NoWeakness, 1));
    }

    // ---- what counts

    private static SelfStudyItem Item(bool? correct, bool review = false, string source = SelfStudySources.Approved,
        string level = "A2") => new()
    {
        Source = source,
        SnapshotJson = SelfStudySnapshots.Write(new QuestionSnapshot("Q ___", "", "SingleChoice", level,
            [new SnapshotOption("A", "a"), new SnapshotOption("B", "b")], ["A"], new SnapshotExplanation("r", null, null))),
        IsReview = review,
        IsCorrect = correct,
        AnsweredAt = correct is null ? null : Day,
        SelectedKeysJson = correct is null ? null : "[\"A\"]",
    };

    private static SelfStudySession Session() => new() { Id = 9, StudentId = 10, Skill = "Grammar", PracticeLevel = "A2" };

    [Fact]
    public void Evidence_ScoresOnlyApprovedQuestionsSeenForTheFirstTime()
    {
        var items = new[]
        {
            Item(true), Item(true), Item(false),
            Item(false, review: true), Item(false, source: SelfStudySources.AiDraft), Item(null),
        };

        var evidence = SelfStudyScoring.Evidence(Session(), items, Day)!;

        Assert.Equal(EvidenceSources.SelfStudy, evidence.Source);
        Assert.Equal(EvidenceFinality.Provisional, evidence.Finality);
        Assert.Equal(2m / 3m, evidence.ScoreRatio);
        Assert.Equal("selfstudy:9", evidence.IdempotencyKey);
        Assert.Equal("self-study:9", evidence.SourceRef);
        Assert.Null(evidence.CefrBand); // a practice session never sets a level
        Assert.Contains("\"scored\":3", evidence.DetailJson);
        Assert.Contains("\"correct\":2", evidence.DetailJson);
        Assert.Contains("\"total\":6", evidence.DetailJson);
    }

    [Fact]
    public void Evidence_IgnoresQuestionsFromAnotherLevel()
    {
        // An A2 session filled with easier A1 questions: those answers say nothing about A2.
        var items = new[] { Item(true), Item(false), Item(false), Item(true, level: "A1"), Item(true, level: "A1"), Item(true, level: "A1") };

        var evidence = SelfStudyScoring.Evidence(Session(), items, Day)!;

        Assert.Equal(1m / 3m, evidence.ScoreRatio);
        Assert.Contains("\"scored\":3", evidence.DetailJson);
        Assert.True(SelfStudyScoring.Scores(items[0], "A2"));
        Assert.False(SelfStudyScoring.Scores(items[3], "A2"));
    }

    [Fact]
    public void Tally_CountsGatedAiQuestionsForTheLevel_ButNotForTheProfile()
    {
        var items = new[] { Item(true), Item(true), Item(true, source: SelfStudySources.AiDraft), Item(false, source: SelfStudySources.AiDraft) };

        Assert.Equal((4, 3), SelfStudyScoring.Tally(items, "A2"));
        Assert.Equal((2, 2), SelfStudyScoring.TallyProfile(items, "A2"));
        Assert.Null(SelfStudyScoring.Evidence(Session(), items, Day)!.ScoreRatio); // two approved answers: not enough for a score
    }

    [Fact]
    public void Evidence_WithOnlyEasierQuestions_OnlyShowsTheStudentStudied()
    {
        var evidence = SelfStudyScoring.Evidence(Session(), [Item(true, level: "A1"), Item(true, level: "A1"), Item(true, level: "A1")], Day)!;

        Assert.Equal(EvidenceFinality.Engagement, evidence.Finality);
        Assert.Null(evidence.ScoreRatio);
    }

    [Fact]
    public void Evidence_WithFewCountedAnswers_OnlyShowsTheStudentStudied()
    {
        var evidence = SelfStudyScoring.Evidence(Session(), [Item(true), Item(true), Item(true, review: true)], Day)!;

        Assert.Equal(EvidenceFinality.Engagement, evidence.Finality);
        Assert.Null(evidence.ScoreRatio);
    }

    [Fact]
    public void Evidence_WithNothingAnswered_IsNone() =>
        Assert.Null(SelfStudyScoring.Evidence(Session(), [Item(null), Item(null)], Day));

    // ---- explanations

    [Theory]
    [InlineData("{\"rationale\":\"Because.\",\"evidenceQuote\":\"q\",\"commonMistakeNote\":null}", "Because.", "q")]
    [InlineData("{\"Rationale\":\"Capital.\"}", "Capital.", null)]
    [InlineData("{\"en\":\"English text.\",\"vi\":\"x\"}", "English text.", null)]
    [InlineData("\"Plain.\"", "Plain.", null)]
    [InlineData("{}", "", null)]
    [InlineData("[1]", "", null)]
    [InlineData("not json", "", null)]
    [InlineData(null, "", null)]
    public void Explanation_IsReadFromEveryShapeTheBankHolds(string? json, string rationale, string? quote)
    {
        var explanation = SelfStudySnapshots.Explanation(json);

        Assert.Equal(rationale, explanation.Rationale);
        Assert.Equal(quote, explanation.EvidenceQuote);
    }
}
