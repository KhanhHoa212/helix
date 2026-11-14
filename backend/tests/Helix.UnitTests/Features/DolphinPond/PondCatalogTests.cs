using Helix.Application.Features.DolphinPond;

namespace Helix.UnitTests.Features.DolphinPond;

public class PondCatalogTests
{
    private static readonly DateOnly Today = new(2026, 11, 14);

    [Fact]
    public void CheckIn_FirstVisit_PaysBaseAndStartsStreak()
    {
        var result = PondCatalog.CheckIn(Today, null, 0);

        Assert.NotNull(result);
        Assert.Equal(PondCatalog.CheckInBase, result.Value.Reward.Amount);
        Assert.Equal(1, result.Value.Streak);
        Assert.Equal("checkin:2026-11-14", result.Value.Reward.SourceKey);
    }

    [Fact]
    public void CheckIn_SameDayTwice_PaysNothing()
    {
        Assert.Null(PondCatalog.CheckIn(Today, Today, 3));
    }

    [Fact]
    public void CheckIn_ConsecutiveDay_GrowsStreakBonus()
    {
        var result = PondCatalog.CheckIn(Today, Today.AddDays(-1), 3);

        Assert.Equal(4, result!.Value.Streak);
        Assert.Equal(PondCatalog.CheckInBase + 3 * PondCatalog.CheckInStreakStep, result.Value.Reward.Amount);
    }

    [Fact]
    public void CheckIn_AfterAGap_RestartsStreak()
    {
        var result = PondCatalog.CheckIn(Today, Today.AddDays(-3), 9);

        Assert.Equal(1, result!.Value.Streak);
        Assert.Equal(PondCatalog.CheckInBase, result.Value.Reward.Amount);
    }

    [Fact]
    public void CheckIn_LongStreak_BonusIsCapped()
    {
        var result = PondCatalog.CheckIn(Today, Today.AddDays(-1), 40);

        Assert.Equal(
            PondCatalog.CheckInBase + PondCatalog.CheckInStreakCap * PondCatalog.CheckInStreakStep,
            result!.Value.Reward.Amount);
    }

    [Theory]
    [InlineData(9, 10, 36)]
    [InlineData(10, 10, 40)]
    [InlineData(0, 10, 0)]
    [InlineData(5, 0, 0)]
    [InlineData(12, 10, 40)]
    public void ScoreCoins_ScalesWithReturnedScore(decimal score, decimal max, int expected)
    {
        Assert.Equal(expected, PondCatalog.ScoreCoins(score, max));
    }

    [Fact]
    public void PracticeCoins_CapsMinutesPerSession()
    {
        var start = new DateTimeOffset(2026, 11, 14, 8, 0, 0, TimeSpan.Zero);

        Assert.Equal(PondCatalog.PracticeCompletion + 12 * PondCatalog.PracticePerMinute,
            PondCatalog.PracticeCoins(start, start.AddMinutes(12.7)));
        Assert.Equal(PondCatalog.PracticeCompletion + PondCatalog.PracticeMinuteCap * PondCatalog.PracticePerMinute,
            PondCatalog.PracticeCoins(start, start.AddHours(5)));
        Assert.Equal(PondCatalog.PracticeCompletion, PondCatalog.PracticeCoins(start, start.AddMinutes(-3)));
    }

    [Fact]
    public void Unpaid_SkipsPaidDuplicateAndZeroActivities()
    {
        var activities = new[]
        {
            new PondActivity("attendance:1", "attendance", 30, null),
            new PondActivity("attendance:2", "attendance", 30, null),
            new PondActivity("attendance:2", "attendance", 30, null),
            new PondActivity("score:7", "score", 0, null),
        };

        var rewards = PondCatalog.Unpaid(activities, ["attendance:1"]);

        var only = Assert.Single(rewards);
        Assert.Equal("attendance:2", only.SourceKey);
    }

    [Theory]
    [InlineData(5_000, "baby")]
    [InlineData(20_000, "juvenile")]
    [InlineData(60_000, "adult")]
    [InlineData(150_000, "legend")]
    public void StageFor_FollowsWeight(int grams, string stage)
    {
        Assert.Equal(stage, PondCatalog.StageFor(grams));
    }

    [Theory]
    [InlineData("Nguyễn Văn An", "An N.")]
    [InlineData("Lan", "Lan")]
    [InlineData("  ", "?")]
    public void ShortName_HidesFullNameOnLeaderboard(string fullName, string expected)
    {
        Assert.Equal(expected, PondCatalog.ShortName(fullName));
    }

    [Fact]
    public void VietnamDate_RollsOverAtMidnightVietnamTime()
    {
        Assert.Equal(new DateOnly(2026, 11, 15), PondCatalog.VietnamDate(new DateTime(2026, 11, 14, 17, 30, 0, DateTimeKind.Utc)));
        Assert.Equal(new DateOnly(2026, 11, 14), PondCatalog.VietnamDate(new DateTime(2026, 11, 14, 16, 30, 0, DateTimeKind.Utc)));
    }

    [Fact]
    public void Catalog_KeysAreUniqueAndFreeItemsCostNothing()
    {
        Assert.Equal(PondCatalog.Items.Count, PondCatalog.Items.Select(i => i.Key).Distinct().Count());
        Assert.All(PondCatalog.FreeItems, key => Assert.Equal(0, PondCatalog.Find(key)!.Price));
        Assert.All(PondCatalog.Items.Where(i => i.Category == PondItemCategory.Food), i => Assert.True(i.GrowthGrams > 0));
    }

    [Fact]
    public void SettleWeight_BurnsAShareOfGainedWeightEachDay()
    {
        Assert.Equal(102_000, PondCatalog.SettleWeight(105_000, Today.AddDays(-1), Today));
        Assert.Equal(105_000, PondCatalog.SettleWeight(105_000, Today, Today));
        Assert.Equal(PondCatalog.StartWeightGrams, PondCatalog.SettleWeight(5_200, Today.AddDays(-400), Today));
    }

    [Fact]
    public void FoodGrowth_GivesLessToBiggerDolphins()
    {
        Assert.Equal(5_500, PondCatalog.FoodGrowth(5_500, 0));
        Assert.Equal(2_750, PondCatalog.FoodGrowth(5_500, PondCatalog.HalfEfficiencyGrams));
        Assert.Equal(50, PondCatalog.FoodEfficiencyPercent(PondCatalog.HalfEfficiencyGrams));
    }

    [Theory]
    [InlineData(100, 50_000, 90_000)]
    [InlineData(300, 110_000, 150_000)]
    public void Economy_SteadyStudySettlesAtABoundedWeight(int coinsPerDay, int min, int max)
    {
        var weight = PondCatalog.StartWeightGrams;
        var day = Today;
        var fish = PondCatalog.Find("fish_snack")!;
        for (var i = 0; i < 200; i++)
        {
            weight = PondCatalog.SettleWeight(weight, day, day.AddDays(1));
            day = day.AddDays(1);
            for (var spent = 0; spent + fish.Price <= coinsPerDay; spent += fish.Price)
                weight += PondCatalog.FoodGrowth(fish.GrowthGrams, weight);
        }

        Assert.InRange(weight, min, max);
    }

    [Theory]
    [InlineData(5_000, "juvenile", false)]
    [InlineData(20_000, "juvenile", true)]
    [InlineData(149_999, "legend", false)]
    [InlineData(150_000, null, true)]
    public void MeetsStage_LocksItemsUntilTheDolphinGrows(int grams, string? stage, bool expected)
    {
        Assert.Equal(expected, PondCatalog.MeetsStage(grams, stage));
    }

    [Fact]
    public void DailyDeals_AreStablePerDayAndNeverFoodOrFree()
    {
        var deals = PondCatalog.DailyDeals(Today);
        Assert.Equal(PondCatalog.DealCount, deals.Count);
        Assert.Equal(deals, PondCatalog.DailyDeals(Today));
        Assert.All(deals, key =>
        {
            var item = PondCatalog.Find(key)!;
            Assert.NotEqual(PondItemCategory.Food, item.Category);
            Assert.True(item.Price > 0);
        });
        Assert.Contains(Enumerable.Range(1, 7), offset => !PondCatalog.DailyDeals(Today.AddDays(offset)).SetEquals(deals));
    }

    [Fact]
    public void PriceOn_TakesTheDealDiscount()
    {
        var crown = PondCatalog.Find("crown")!;
        Assert.Equal(840, PondCatalog.PriceOn(crown, new HashSet<string> { "crown" }));
        Assert.Equal(1_200, PondCatalog.PriceOn(crown, new HashSet<string>()));
    }

    [Fact]
    public void IsHungry_AfterADayWithoutFood()
    {
        Assert.True(PondCatalog.IsHungry(null, Today));
        Assert.False(PondCatalog.IsHungry(Today.AddDays(-1), Today));
        Assert.True(PondCatalog.IsHungry(Today.AddDays(-2), Today));
    }

    [Fact]
    public void CollectionActivities_PaySetsStagesAndStreaksWithStableKeys()
    {
        var owned = new HashSet<string>(StringComparer.Ordinal) { "sailor_cap", "float_ring", "life_vest", "grad_cap" };
        var activities = PondCatalog.CollectionActivities(owned, 65_000, 8);
        var keys = activities.Select(a => a.SourceKey).ToList();

        Assert.Contains("set:little_sailor", keys);
        Assert.DoesNotContain("set:scholar", keys);
        Assert.Contains("milestone:stage:juvenile", keys);
        Assert.Contains("milestone:stage:adult", keys);
        Assert.DoesNotContain("milestone:stage:legend", keys);
        Assert.Contains("milestone:streak:3", keys);
        Assert.Contains("milestone:streak:7", keys);
        Assert.DoesNotContain("milestone:streak:14", keys);
        Assert.Equal(keys.Count, keys.Distinct().Count());
    }

    [Fact]
    public void Sets_OnlyUseCatalogItems()
    {
        Assert.All(PondCatalog.Sets.SelectMany(s => s.Items), key => Assert.NotNull(PondCatalog.Find(key)));
    }

    [Theory]
    [InlineData("baby")]
    [InlineData("juvenile")]
    [InlineData("adult")]
    [InlineData("legend")]
    [InlineData("ancient")]
    public void DecorSlots_LetEveryOwnedDecorationIntoThePond(string stage)
    {
        var decorCount = PondCatalog.Items.Count(item => item.Category == PondItemCategory.Decor);
        Assert.Equal(decorCount, PondCatalog.DecorSlots(stage));
    }

    [Fact]
    public void ParseDecor_HandlesEmptyLayouts()
    {
        Assert.Empty(PondCatalog.ParseDecor(""));
        Assert.Equal(new[] { "kelp", "crab" }, PondCatalog.ParseDecor("kelp,crab"));
    }
}
