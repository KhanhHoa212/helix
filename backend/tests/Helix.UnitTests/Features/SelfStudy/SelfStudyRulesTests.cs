using Helix.Application.Features.LearningCompanion;
using Helix.Application.Features.SelfStudy;
using Helix.Domain.Entities;

namespace Helix.UnitTests.Features.SelfStudy;

/// <summary>The pure rules of self-study: which level, which questions, what counts.</summary>
public class SelfStudyRulesTests
{
    private static readonly DateTimeOffset Day = new(2026, 11, 1, 3, 0, 0, TimeSpan.Zero);

    // ---- the practice level: the latest 20 answers that count at the level, from at least two sessions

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
    public void Practice_TwentyAnswersAtEightyPercentFromTwoSessions_MoveOneLevelUp() =>
        Assert.Equal("B1", SelfStudyLevels.Practice("A2", null, [Done("A2", 8, 10), Done("A2", 8, 10, daysAgo: 2)]));

    [Fact]
    public void Practice_FourShortSessions_WeighLikeTwoLongOnes() =>
        Assert.Equal("B1", SelfStudyLevels.Practice("A2", null,
            [Done("A2", 4), Done("A2", 4, daysAgo: 2), Done("A2", 4, daysAgo: 3), Done("A2", 4, daysAgo: 4)]));

    [Fact]
    public void Practice_TwoShortGoodSessions_AreNotEnoughEvidence() =>
        // Ten answers, however good, are half a window.
        Assert.Equal("A2", SelfStudyLevels.Practice("A2", null, [Done("A2", 4), Done("A2", 5, daysAgo: 2)]));

    [Fact]
    public void Practice_OnePerfectLongSession_IsNotEnough_ItNeedsASecondSession()
    {
        var standing = SelfStudyLevels.Standing("A2", null, [Done("A2", 20, 20)]);

        Assert.Equal(("A2", 20, 20, 1), (standing.Level, standing.Answered, standing.Correct, standing.Sessions));
    }

    [Fact]
    public void Practice_AGoodLongSessionThenAWeakShortOne_StillMovesUp() =>
        // The latest 20: the short session's 5 (3 right) and 15 of the long one (all right) — 18 of 20.
        Assert.Equal("B1", SelfStudyLevels.Practice("A2", null, [Done("A2", 3), Done("A2", 20, 20, daysAgo: 2)]));

    [Fact]
    public void Practice_FortyPercentOrLess_MovesOneLevelDown() =>
        Assert.Equal("A1", SelfStudyLevels.Practice("A2", null, [Done("A2", 4, 10), Done("A2", 4, 10, daysAgo: 2)]));

    [Theory]
    [InlineData(7, 7)] // 14 of 20
    [InlineData(10, 5)] // 15 of 20
    [InlineData(5, 4)] // 9 of 20
    public void Practice_OtherwiseStaysAtTheLevel(int newer, int older) =>
        Assert.Equal("A2", SelfStudyLevels.Practice("A2", null, [Done("A2", newer, 10), Done("A2", older, 10, daysAgo: 2)]));

    [Fact]
    public void Practice_ALevelChange_StartsTheCountAgain() =>
        // Just moved down to A1: the weak A2 answers before it say nothing about A1, and do not move practice again.
        Assert.Equal("A1", SelfStudyLevels.Practice("A2", null,
            [Done("A1", 5), Done("A2", 2, 10, daysAgo: 2), Done("A2", 2, 10, daysAgo: 3)]));

    [Fact]
    public void Practice_NeverMovesMoreThanTwoLevelsFromTheMeasuredOne()
    {
        // Measured B1: practice may go from A1 up to C1, and no further.
        Assert.Equal("C1", SelfStudyLevels.Practice("B1", null, [Done("C1", 10, 10), Done("C1", 10, 10, daysAgo: 2)]));
        Assert.Equal("A1", SelfStudyLevels.Practice("B1", null, [Done("A1", 0, 10), Done("A1", 0, 10, daysAgo: 2)]));
    }

    [Fact]
    public void Practice_MeasuredPreA1_CanClimbToA2()
    {
        // As student 27's vocabulary on 3 December: 17 of the latest 20 at A1, from three sessions.
        var a1 = new[] { Done("A1", 8, 10), Done("A1", 8, 9, daysAgo: 2), Done("A1", 9, 9, daysAgo: 3) };
        Assert.Equal("A2", SelfStudyLevels.Practice("PreA1", null, a1));
        // At A2 it is as high as self-study goes from PreA1.
        Assert.Null(SelfStudyLevels.Standing("PreA1", null, [Done("A2", 8, 10), .. a1]).NextLevel);
    }

    [Fact]
    public void Practice_ANewMeasurement_StartsAgainFromIt() =>
        // The sessions are from before the placement, so they say nothing about the new level.
        Assert.Equal("B2", SelfStudyLevels.Practice("B2", Day, [Done("A2", 10, 10), Done("A2", 10, 10, daysAgo: 2)]));

    [Fact]
    public void Practice_ASessionStartedBeforeANewMeasurement_DoesNotCount_EvenWhenItEndedAfterIt()
    {
        // As student 27's grammar on 14 December: a PreA1 set started the day before, closed 20 seconds after a placement
        // measured A2. Its level and questions were chosen before the placement.
        var leftOpen = new PracticedSession("PreA1", 6, 2, Day.AddSeconds(20), StartedAt: Day.AddHours(-14));
        var standing = SelfStudyLevels.Standing("A2", Day, [leftOpen]);
        Assert.Equal(("A2", 0), (standing.Level, standing.Answered));

        // A set started after the placement counts as before.
        var after = new PracticedSession("A2", 5, 4, Day.AddHours(2), StartedAt: Day.AddHours(1));
        standing = SelfStudyLevels.Standing("A2", Day, [after, leftOpen]);
        Assert.Equal(("A2", 5, 4), (standing.Level, standing.Answered, standing.Correct));
    }

    [Fact]
    public void Standing_NamesTheWindowSoFar_AndAMoveStartsTheNextLevelEmpty()
    {
        Assert.Equal(new LevelStanding("A2", "B1", 8, 6, 1, 0, MeasuredLevel: "A2"), SelfStudyLevels.Standing("A2", null, [Done("A2", 6, 8)]));
        // Four good short sessions moved A1 practice to A2; from A1 self-study goes up to B1.
        Assert.Equal(new LevelStanding("A2", "B1", 0, 0, 0, 1), SelfStudyLevels.Standing(null, null,
            [Done("A1", 4), Done("A1", 4, daysAgo: 2), Done("A1", 4, daysAgo: 3), Done("A1", 4, daysAgo: 4)]));
        Assert.Equal(new LevelStanding("C2", null, 0, 0, 0, 0, MeasuredLevel: "C2"), SelfStudyLevels.Standing("C2", null, []));
    }

    [Fact]
    public void Standing_AtPlacementCeilingBelowC2_DistinguishesArrivedFromReadyForRetake()
    {
        // Measured PreA1 -> ceiling is A2 (+2 levels). Just arrived at A2: capped, but not yet ready to retake.
        var arrived = SelfStudyLevels.Standing("PreA1", null, [Done("A1", 10, 10), Done("A1", 10, 10, daysAgo: 2)]);
        Assert.Equal("A2", arrived.Level);
        Assert.Null(arrived.NextLevel);
        Assert.True(arrived.CappedByPlacement);
        Assert.False(arrived.ReadyForPlacementRetake);

        // Once 20 scored answers at A2 pass the level-up bar (>=16 right from >=2 sessions), ready for placement retake.
        var mastered = SelfStudyLevels.Standing("PreA1", null, [Done("A2", 9, 10), Done("A2", 8, 10, daysAgo: 2)]);
        Assert.Equal("A2", mastered.Level);
        Assert.Null(mastered.NextLevel);
        Assert.True(mastered.CappedByPlacement);
        Assert.True(mastered.ReadyForPlacementRetake);

        // Measured C2: at the top of the CEFR scale, not artificially capped by placement.
        var topCefr = SelfStudyLevels.Standing("C2", null, [Done("C2", 10, 10), Done("C2", 10, 10, daysAgo: 2)]);
        Assert.False(topCefr.CappedByPlacement);
        Assert.False(topCefr.ReadyForPlacementRetake);
    }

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
    public void Questions_WithNothingNewAnywhere_GiveAShortReview_TheLastWrongFirst()
    {
        // As student 27 on 2 December: every PreA1 and A1 grammar question done, and a set of 20 asked for.
        var bank = Enumerable.Range(1, 9).Select(i => Q(i, "PreA1")).Concat(Enumerable.Range(21, 20).Select(i => Q(i, "A1"))).ToArray();
        var seen = bank.ToDictionary(q => q.FamilyId, q => Day.AddDays(-q.VersionId));
        var wrong = new HashSet<long> { 4 };

        var picked = SelfStudySelector.Questions(bank, seen, "PreA1", NoWeakness, seed: 7, count: 20, lastWrong: wrong);

        Assert.Equal(SelfStudyPolicy.Default.ReviewOnlyQuestions, picked.Count);
        Assert.All(picked, p => Assert.True(p.IsReview));
        Assert.Contains(picked, p => p.Question.VersionId == 4);
        // The rest is review at the level first, seen longest ago first.
        Assert.All(picked, p => Assert.Equal("PreA1", p.Question.Cefr));
    }

    [Fact]
    public void Questions_WithOneNewQuestionLeft_KeepTheSizeAskedFor()
    {
        var bank = Enumerable.Range(1, 20).Select(i => Q(i, "A2")).ToArray();
        var seen = Enumerable.Range(1, 19).ToDictionary(i => (long)i, i => Day.AddDays(-i));

        var picked = SelfStudySelector.Questions(bank, seen, "A2", NoWeakness, seed: 7, count: 10);

        Assert.Equal(10, picked.Count);
        Assert.Single(picked, p => !p.IsReview);
    }

    [Fact]
    public void Questions_WithNothingNew_AndASmallSession_KeepIt() =>
        Assert.Equal(3, SelfStudySelector.Questions(Enumerable.Range(1, 9).Select(i => Q(i, "A2")).ToArray(),
            Enumerable.Range(1, 9).ToDictionary(i => (long)i, i => Day.AddDays(-i)), "A2", NoWeakness, seed: 7, count: 3).Count);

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
