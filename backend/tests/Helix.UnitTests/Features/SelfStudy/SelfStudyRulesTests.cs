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
        Assert.Equal([1L, 4L], picked.Skip(1).Take(2).Select(p => p.Question.VersionId).Order());
        Assert.Equal(3, picked[3].Question.VersionId);
        // The review: seen longest ago first. B1 is never used while anything else is left.
        Assert.Equal([7L, 6L], picked.Skip(4).Select(p => p.Question.VersionId));
        Assert.Equal([false, false, false, false, true, true], picked.Select(p => p.IsReview));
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

    private static SelfStudyItem Item(bool? correct, bool review = false, string source = SelfStudySources.Approved) => new()
    {
        Source = source,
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
