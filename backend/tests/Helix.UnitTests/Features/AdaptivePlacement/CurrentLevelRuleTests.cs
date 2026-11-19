using Helix.Application.Features.AdaptivePlacement;

namespace Helix.UnitTests.Features.AdaptivePlacement;

/// <summary>The between-tests rule for a student's level: rise at once, fall only on a second lower result.</summary>
public class CurrentLevelRuleTests
{
    private static readonly DateTimeOffset Start = new(2026, 11, 1, 9, 0, 0, TimeSpan.Zero);

    /// <summary>Results from "B2" or "B2:v2" tokens, oldest first; a token with no level ("-") is a result that set none.</summary>
    private static CurrentLevel Resolve(params string[] tokens) => CurrentLevelRule.Resolve(tokens.Select((token, i) =>
    {
        var parts = token.Split(':');
        return new LevelResult(i + 1, Start.AddDays(i), parts[0] == "-" ? null : parts[0], !(parts.Length > 1 && parts[1] == "v2"));
    }));

    [Fact]
    public void NoResults_MeansNoLevel() => Assert.Equal(CurrentLevel.None, CurrentLevelRule.Resolve([]));

    [Fact]
    public void TheFirstResult_IsTheLevel()
    {
        var level = Resolve("B1");

        Assert.Equal("B1", level.Confirmed);
        Assert.Equal("B1", level.Latest);
        Assert.False(level.Holding);
    }

    [Theory]
    [InlineData("A2", "B1", "B1")]
    [InlineData("B1", "B1", "B1")]
    [InlineData("A1", "C1", "C1")]
    public void ANewResultAtOrAboveTheLevel_IsTakenAtOnce(string before, string after, string expected)
    {
        var level = Resolve(before, after);

        Assert.Equal(expected, level.Confirmed);
        Assert.False(level.Holding);
    }

    [Fact]
    public void AFirstLowerResult_IsHeld_AndSaysSo()
    {
        var level = Resolve("B2", "A2");

        Assert.Equal("B2", level.Confirmed);
        Assert.Equal(1L, level.ConfirmedAttemptId);
        Assert.Equal("A2", level.Latest);
        Assert.True(level.Holding);
        Assert.Equal("A2", level.HeldLevel);
    }

    [Theory]
    [InlineData("B2", "B1", "A2", "B1")] // the higher of the two lower results
    [InlineData("B2", "A2", "B1", "B1")]
    [InlineData("B2", "A2", "A2", "A2")]
    [InlineData("C1", "B1", "B1", "B1")]
    public void TwoLowerResultsInARow_BringTheLevelDownToTheHigherOfThem(string top, string first, string second, string expected)
    {
        var level = Resolve(top, first, second);

        Assert.Equal(expected, level.Confirmed);
        Assert.False(level.Holding);
        Assert.Equal(second, level.Latest);
    }

    [Fact]
    public void AResultThatReturnsToTheLevelAfterALowOne_ClearsTheHold()
    {
        var level = Resolve("B2", "A1", "B2");

        Assert.Equal("B2", level.Confirmed);
        Assert.False(level.Holding);
        Assert.Null(level.HeldLevel);
    }

    [Fact]
    public void AResultAboveTheLevelAfterALowOne_RaisesItAndClearsTheHold()
    {
        var level = Resolve("B1", "A1", "C1");

        Assert.Equal("C1", level.Confirmed);
        Assert.False(level.Holding);
    }

    [Fact]
    public void AResultThatSetNoLevel_ChangesNothing()
    {
        Assert.Equal(Resolve("B2", "A2"), Resolve("B2", "-", "A2", "-"));
        var level = Resolve("B2", "-");
        Assert.Equal("B2", level.Confirmed);
        Assert.Equal("B2", level.Latest);
        Assert.False(level.Holding);
    }

    [Fact]
    public void OnlyResultsWithoutALevel_MeanNoLevel() => Assert.Equal(CurrentLevel.None, Resolve("-", "-"));

    [Fact]
    public void ALevelConfirmedByV2_IsNotProtectedFromTheFirstV3Result()
    {
        // v2 placed students too low, so a higher level held from v2 is not worth holding on to: v3 replaces it at once.
        var level = Resolve("B2:v2", "A2");

        Assert.Equal("A2", level.Confirmed);
        Assert.False(level.Holding);
    }

    [Fact]
    public void ALevelConfirmedByV3_IsHeldAgainstALowerV3Result()
    {
        var level = Resolve("B2", "A2");

        Assert.Equal("B2", level.Confirmed);
        Assert.True(level.Holding);
    }

    [Fact]
    public void ALowerV2Result_IsHeldLikeAnyOther()
    {
        var level = Resolve("B2:v2", "A2:v2");

        Assert.Equal("B2", level.Confirmed);
        Assert.True(level.Holding);
    }

    [Fact]
    public void TheOrderIsTimeThenAttempt_NotTheOrderOfTheList()
    {
        var results = new[]
        {
            new LevelResult(2, Start.AddDays(5), "A2", true),
            new LevelResult(1, Start, "B2", true),
        };

        var level = CurrentLevelRule.Resolve(results);

        Assert.Equal("B2", level.Confirmed);
        Assert.Equal("A2", level.Latest);
        Assert.True(level.Holding);
    }

    [Fact]
    public void ALongRun_FollowsASteadyDecline_OneTestBehind()
    {
        // 6 tests of a student who really fell from B2 to A2: after the first low result the old level still shows, after the second it drops.
        Assert.Equal("B2", Resolve("B2", "B2", "A2").Confirmed);
        Assert.Equal("A2", Resolve("B2", "B2", "A2", "A2").Confirmed);
        Assert.Equal("A2", Resolve("B2", "B2", "A2", "A2", "A2", "A2").Confirmed);
    }
}
