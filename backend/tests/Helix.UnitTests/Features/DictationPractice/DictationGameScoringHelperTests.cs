using Helix.Application.Features.DictationPractice.Helpers;
using Helix.Domain.Entities;

namespace Helix.UnitTests.Features.DictationPractice;

public class DictationGameScoringHelperTests
{
    [Theory]
    [InlineData("I'd like an iced coffee with milk, please.", "i would like an iced coffee with milk please", true)]
    [InlineData("She didn't go home early.", "she did not go home early", true)]
    [InlineData("Can I pay by credit card here?", "can i pay by credit card here", true)]
    [InlineData("Turn off the lights when you leave.", "turn on the lights when you leave", false)]
    [InlineData("Where is the boarding gate?", "", false)]
    public void IsSentenceMatch_HandlesNormalizationAndContractions(
        string expected,
        string submitted,
        bool expectedMatch)
    {
        var result = DictationGameScoringHelper.IsSentenceMatch(expected, submitted);
        Assert.Equal(expectedMatch, result);
    }

    [Theory]
    [InlineData(100, true, 3, "S")]
    [InlineData(95, true, 3, "S")]
    [InlineData(80, true, 2, "A")]
    [InlineData(60, true, 1, "B")]
    [InlineData(59, true, 0, "C")]
    [InlineData(95, false, 0, "C")]
    public void ComputeStarsAndRank_FollowsThresholds(
        int accuracy,
        bool completed,
        int expectedStars,
        string expectedRank)
    {
        var (stars, rank) = DictationGameScoringHelper.ComputeStarsAndRank(accuracy, completed);
        Assert.Equal(expectedStars, stars);
        Assert.Equal(expectedRank, rank);
    }

    [Fact]
    public void ComputePlayerStats_UnlocksAllExpectedBadges()
    {
        var baseTime = new DateTimeOffset(2026, 11, 1, 10, 0, 0, TimeSpan.Zero);
        var attempts = new List<DictationGameAttempt>
        {
            new()
            {
                DeckId = 1,
                GameMode = "ListenAndType",
                StarsEarned = 3,
                MaxCombo = 6,
                ScoreXp = 200,
                IsCompleted = true,
                CompletedAt = baseTime
            },
            new()
            {
                DeckId = 1,
                GameMode = "MeaningRecall",
                StarsEarned = 2,
                MaxCombo = 4,
                ScoreXp = 150,
                IsCompleted = true,
                CompletedAt = baseTime.AddDays(1)
            },
            new()
            {
                DeckId = 2,
                GameMode = "ListenAndType",
                StarsEarned = 2,
                MaxCombo = 3,
                ScoreXp = 160,
                IsCompleted = true,
                CompletedAt = baseTime.AddDays(2)
            }
        };

        var deckSources = new Dictionary<long, string>
        {
            [1] = "System",
            [2] = "AiGenerated"
        };

        var stats = DictationGameScoringHelper.ComputePlayerStats(attempts, deckSources, 2);

        Assert.Equal(510, stats.TotalXp);
        Assert.Equal(3, stats.Level);
        Assert.Equal(10, stats.CurrentLevelXp);
        Assert.Equal(7, stats.TotalStars); // 3+2 on deck 1 + 2 on deck 2
        Assert.Equal(6, stats.BestCombo);
        Assert.Equal(2, stats.StagesCleared);
        Assert.Equal(3, stats.DistinctActiveDays);
        Assert.Contains("first_quest", stats.UnlockedBadges);
        Assert.Contains("perfectionist", stats.UnlockedBadges);
        Assert.Contains("combo_master", stats.UnlockedBadges);
        Assert.Contains("bilingual_master", stats.UnlockedBadges);
        Assert.Contains("streak_runner", stats.UnlockedBadges);
        Assert.Contains("ai_explorer", stats.UnlockedBadges);
    }

    [Theory]
    [InlineData("A1", "Cap1")]
    [InlineData("a1", "Cap1")]
    [InlineData("A2", "Cap2")]
    [InlineData("B1", "Cap3")]
    [InlineData("B2", "Cap3")]
    [InlineData("C1", "Cap3")]
    [InlineData(null, "Cap3")]
    public void DeriveGradeBand_MapsCefrLevelToExpectedBand(string? cefrLevel, string expectedBand)
    {
        Assert.Equal(expectedBand, DictationGameScoringHelper.DeriveGradeBand(cefrLevel));
    }

    [Theory]
    [InlineData("Cap1", "Cap1")]
    [InlineData("cap2", "Cap2")]
    [InlineData("CAP3", "Cap3")]
    [InlineData("unknown", null)]
    [InlineData(null, null)]
    public void NormalizeGradeBandFilter_AcceptsOnlySupportedBands(string? raw, string? expected)
    {
        Assert.Equal(expected, DictationGameScoringHelper.NormalizeGradeBandFilter(raw));
    }
}
