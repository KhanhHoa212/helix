using Helix.Application.Features.AdaptivePlacement;
using static Helix.Application.Features.AdaptivePlacement.AdaptivePlacementPolicy;

namespace Helix.UnitTests.Features.AdaptivePlacement;

public class PlacementEstimatorTests
{
    private static readonly PlacementEstimatorSettings S = PlacementEstimatorSettings.Default;
    private static SkillPosterior Fresh(double prior = 2.5) => new(S, prior);

    private static Observation Answer(string skill, string level, bool right, long sequence, bool repeated = false) =>
        new(skill, level, right ? 1m : 0m, 1m, sequence, repeated);

    // ---- the posterior

    [Fact]
    public void Prior_IsCenteredOnTheStartingLevelAndRatherWide()
    {
        var p = Fresh(2.5);

        // The grid stops half a level beyond PreA1 and C2, which cuts a little more off the low side, so the mean sits a touch above 2.5,
        // and cuts the spread of 2.0 down to about 1.66.
        Assert.InRange(p.Mean, 2.4, 2.7);
        Assert.InRange(p.Sd, 1.5, 1.8);
        Assert.Equal(3, p.Level);
    }

    [Fact]
    public void StartingLevelA2_PutsThePriorHalfwayIntoTheBand()
    {
        Assert.Equal(2.5, S.PriorMeanFor("A2"));
        Assert.Equal(0.5, S.PriorMeanFor("PreA1"));
    }

    [Fact]
    public void ARightAnswerAboveTheEstimateRaisesIt_AWrongAnswerBelowLowersIt()
    {
        var up = Fresh();
        up.Update(rank("B2"), true);
        var down = Fresh();
        down.Update(rank("A1"), false);

        Assert.True(up.Mean > Fresh().Mean, $"{up.Mean}");
        Assert.True(down.Mean < Fresh().Mean, $"{down.Mean}");
    }

    [Fact]
    public void EveryFurtherRightAnswerRaisesTheMeanAndShrinksTheDoubt()
    {
        var p = Fresh();
        var lastMean = p.Mean;
        var lastSd = p.Sd;
        foreach (var level in new[] { "B1", "B1", "B2", "B2", "C1", "C1" })
        {
            p.Update(rank(level), true);
            Assert.True(p.Mean > lastMean, $"mean {p.Mean} after {level}");
            lastMean = p.Mean;
        }
        Assert.True(p.Sd < lastSd, "six right answers must leave less doubt than none");
    }

    [Fact]
    public void ManyRightAnswersAtTheTopEndAtC2_AndManyWrongAtTheBottomEndAtPreA1()
    {
        var top = Fresh();
        var bottom = Fresh();
        for (var i = 0; i < 8; i++)
        {
            top.Update(rank("C2"), true);
            bottom.Update(rank("PreA1"), false);
        }

        Assert.Equal(6, top.Level);
        Assert.Equal(0, bottom.Level);
        Assert.InRange(top.Mean, 5.3, 6.5);
        Assert.InRange(bottom.Mean, -0.5, 0.7);
    }

    [Fact]
    public void OneWrongAnswerToAnEasyQuestion_DoesNotCrushALearnerWhoAnsweredHardOnesRight()
    {
        // The slip term: without it a single wrong A2 answer would be taken as proof that a C1 learner is not at C1.
        var p = Fresh();
        for (var i = 0; i < 6; i++) p.Update(rank("C1"), true);
        p.Update(rank("A2"), false);

        Assert.True(p.Level >= 5, $"level {p.Level}, mean {p.Mean}");
    }

    [Fact]
    public void WithoutASlipTerm_TheSameWrongAnswerWouldHaveDoneMoreDamage()
    {
        var withSlip = new SkillPosterior(S, 2.5);
        var noSlip = new SkillPosterior(S with { Slip = 0 }, 2.5);
        foreach (var p in new[] { withSlip, noSlip })
        {
            for (var i = 0; i < 6; i++) p.Update(rank("C1"), true);
            p.Update(rank("A2"), false);
        }

        Assert.True(noSlip.Mean < withSlip.Mean, $"{noSlip.Mean} vs {withSlip.Mean}");
    }

    [Fact]
    public void AnAnswerToAQuestionSeenBefore_MovesTheEstimateLessThanAFreshOne()
    {
        var fresh = Fresh();
        var repeated = Fresh();
        fresh.Update(rank("B2"), true);
        repeated.Update(rank("B2"), true, S.RepeatAnswerWeight);

        Assert.True(repeated.Mean > Fresh().Mean && repeated.Mean < fresh.Mean, $"{repeated.Mean} vs {fresh.Mean}");
    }

    [Fact]
    public void TheProbabilityOfARightAnswer_RisesWithTheLearnerAndFallsWithTheQuestion()
    {
        var p = Fresh();

        Assert.True(p.AnswerProbability(4, 3) > p.AnswerProbability(3, 3));
        Assert.True(p.AnswerProbability(3, 3) > p.AnswerProbability(3, 4));
        Assert.InRange(p.AnswerProbability(3, 3), 0.75, 0.85);      // about 80 percent at the learner's own level
        Assert.InRange(p.AnswerProbability(3, 2), 0.90, 0.97);      // easier: nearly always right
        Assert.InRange(p.AnswerProbability(3, 4), 0.35, 0.55);      // one level up: about even
        Assert.InRange(p.AnswerProbability(0, 6), 0.20, 0.27);      // far too hard: guessing, less a slip
    }

    [Fact]
    public void TheMostInformativeQuestion_IsNearTheEstimate_AndFollowsIt()
    {
        var low = Fresh(1.0);
        var high = Fresh(5.0);
        int Best(SkillPosterior p) => Enumerable.Range(0, Levels.Length).MaxBy(l => p.ExpectedInformation(l));

        Assert.InRange(Best(low), 1, 2);
        Assert.InRange(Best(high), 5, 6);
        Assert.All(Enumerable.Range(0, Levels.Length), l => Assert.True(low.ExpectedInformation(l) > 0));
    }

    [Fact]
    public void TheSameAnswersAlwaysGiveTheSameEstimate()
    {
        SkillPosterior Run()
        {
            var p = Fresh();
            foreach (var (level, right) in new[] { ("A2", true), ("B1", true), ("B2", false), ("B1", true), ("B2", true) }) p.Update(rank(level), right);
            return p;
        }

        Assert.Equal(Run().Mean, Run().Mean);
        Assert.Equal(Run().Sd, Run().Sd);
    }

    // ---- building the estimate from the answers of an attempt

    [Fact]
    public void Build_UsesAnswersInSequenceOrder_AndKeepsTheSkillsApart()
    {
        var history = new[]
        {
            Answer("Grammar", "C1", true, 3), Answer("Vocabulary", "A1", false, 2), Answer("Grammar", "B2", true, 1),
        };

        var built = PlacementEstimator.Build(history, S, 2.5);
        var reversed = PlacementEstimator.Build(history.Reverse(), S, 2.5);

        Assert.True(built["Grammar"].Mean > 3.0);
        Assert.True(built["Vocabulary"].Mean < Fresh().Mean);
        Assert.Equal(Fresh().Mean, built["Reading"].Mean, 9); // nothing answered: still the prior
        Assert.Equal(built["Grammar"].Mean, reversed["Grammar"].Mean, 9);
    }

    [Fact]
    public void Build_SkipsAnswersItCannotRead()
    {
        var history = new[]
        {
            new Observation("Grammar", "Z9", 1, 1, 1),       // an unknown level
            new Observation("Cooking", "B1", 1, 1, 2),       // an unknown skill
            new Observation("Grammar", "B1", 1, 0, 3),       // nothing was at stake
        };

        var built = PlacementEstimator.Build(history, S, 2.5);

        Assert.Equal(Fresh().Mean, built["Grammar"].Mean, 9);
    }

    [Fact]
    public void Build_CountsAPartlyRightAnswerAsWrong()
    {
        var partly = PlacementEstimator.Build([new Observation("Grammar", "B2", 0.5m, 1m, 1)], S, 2.5);
        var wrong = PlacementEstimator.Build([new Observation("Grammar", "B2", 0m, 1m, 1)], S, 2.5);

        Assert.Equal(wrong["Grammar"].Mean, partly["Grammar"].Mean, 9);
    }

    [Fact]
    public void Build_WeighsRepeatedAnswersLess()
    {
        var fresh = PlacementEstimator.Build([Answer("Grammar", "B2", true, 1)], S, 2.5);
        var repeated = PlacementEstimator.Build([Answer("Grammar", "B2", true, 1, repeated: true)], S, 2.5);

        Assert.True(repeated["Grammar"].Mean < fresh["Grammar"].Mean);
    }

    // ---- reading the result

    [Theory]
    [InlineData(new[] { 3, 3, 3 }, 3)]
    [InlineData(new[] { 4, 3, 2 }, 3)]
    [InlineData(new[] { 5, 5, 3 }, 4)]      // 4.33
    [InlineData(new[] { 2, 3, 3 }, 3)]      // 2.67
    [InlineData(new[] { 2, 2, 3 }, 2)]      // 2.33
    [InlineData(new[] { 2, 3, 2, 3 }, 3)]   // 2.5 rounds up
    [InlineData(new[] { 0, 0, 1 }, 0)]
    [InlineData(new[] { 6, 6, 6 }, 6)]
    public void OverallLevel_IsTheRoundedMeanOfTheSkillLevels(int[] skills, int expected) =>
        Assert.Equal(expected, PlacementEstimator.OverallLevel(skills));

    [Fact]
    public void OverallLevel_OfNothing_IsTheLowestLevel() => Assert.Equal(0, PlacementEstimator.OverallLevel([]));

    [Theory]
    [InlineData(new[] { 3, 3, 3 }, 0)]
    [InlineData(new[] { 5, 5, 3 }, 2)]
    [InlineData(new[] { 6, 6, 2 }, 4)]
    public void Spread_IsHowFarApartTheSkillsAre(int[] skills, int expected) =>
        Assert.Equal(expected, PlacementEstimator.Spread(skills));

    [Fact]
    public void Summarize_ListsTheThreeSkillsInOrder()
    {
        var built = PlacementEstimator.Build([Answer("Reading", "C1", true, 1)], S, 2.5);

        var summary = PlacementEstimator.Summarize(built);

        Assert.Equal(["Grammar", "Vocabulary", "Reading"], summary.Select(s => s.Skill));
        Assert.True(summary[2].Mean > summary[0].Mean);
    }

    // ---- the settings

    [Fact]
    public void TheDefaultSettings_AreValid() => Assert.True(PlacementEstimatorSettings.Default.IsValid);

    [Theory]
    [InlineData(-0.1, 2.0, 0.03, 0.55)]   // a negative guess rate
    [InlineData(0.25, 0.0, 0.03, 0.55)]   // no slope
    [InlineData(0.25, 2.0, 0.5, 0.55)]    // a slip of half the answers
    [InlineData(0.25, 2.0, 0.03, 0.05)]   // a stopping threshold that can never be met
    public void SettingsOutsideTheirRange_AreRefused(double guess, double slope, double slip, double stopSd) =>
        Assert.False(new PlacementEstimatorSettings(Guess: guess, Slope: slope, Slip: slip, StopSd: stopSd).IsValid);

    private static int rank(string level) => Rank(level);
}
