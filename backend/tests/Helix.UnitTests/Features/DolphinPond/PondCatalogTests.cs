using Helix.Application.Features.DolphinPond;

namespace Helix.UnitTests.Features.DolphinPond;

public class PondCatalogTests
{
    private static readonly DateOnly Today = new(2026, 11, 14);

    [Fact]
    public void CheckIn_FirstVisit_PaysDayOneAndStartsStreak()
    {
        var result = PondCatalog.CheckIn(Today, null, 0);

        Assert.NotNull(result);
        Assert.Equal(15, result.Value.Reward.Amount);
        Assert.Equal(1, result.Value.Streak);
        Assert.Equal("checkin:2026-11-14", result.Value.Reward.SourceKey);
    }

    [Fact]
    public void CheckIn_SameDayTwice_PaysNothing()
    {
        Assert.Null(PondCatalog.CheckIn(Today, Today, 3));
    }

    [Theory]
    [InlineData(0, 1, 15)]
    [InlineData(3, 4, 30)]
    [InlineData(6, 7, 50)]
    [InlineData(7, 8, 15)]
    [InlineData(13, 14, 50)]
    public void CheckIn_ConsecutiveDays_FollowTheRepeatingStreakWeek(int streak, int next, int coins)
    {
        var result = PondCatalog.CheckIn(Today, Today.AddDays(-1), streak);

        Assert.Equal(next, result!.Value.Streak);
        Assert.Equal(coins, result.Value.Reward.Amount);
    }

    [Fact]
    public void CheckIn_AfterAGap_RestartsTheWeek()
    {
        var result = PondCatalog.CheckIn(Today, Today.AddDays(-3), 9);

        Assert.Equal(1, result!.Value.Streak);
        Assert.Equal(15, result.Value.Reward.Amount);
    }

    [Fact]
    public void CheckIn_LongStreak_StaysWithinTheWeeklyBudget()
    {
        Assert.Equal(215, PondCatalog.CheckInWeek.Sum());
        Assert.True(PondCatalog.IsChestDay(7));
        Assert.True(PondCatalog.IsChestDay(21));
        Assert.False(PondCatalog.IsChestDay(8));
        Assert.Equal(3, PondCatalog.StreakWeekDay(45));
    }

    [Fact]
    public void NextChestSkin_GivesUnownedARankSkinsThenRunsOut()
    {
        var dolphin = new Helix.Domain.Entities.StudentDolphin { Species = "orca", WeightGrams = 5000, GrowthLevel = 1 };
        var owned = new HashSet<string>();
        var given = new List<string>();
        for (string? skin; (skin = PondCatalog.NextChestSkin(dolphin, owned)) is not null;)
        {
            given.Add(skin);
            owned.Add(skin);
        }
        Assert.Equal(["sunset", "mint", "lavender", "polar_night"], given);
        Assert.All(given, key => Assert.Equal("rare", PondCatalog.Find(key)!.Rarity));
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
    public void SettleWeight_GentleUpkeep_DependsOnVisitsAndMeals()
    {
        var yesterday = Today.AddDays(-1);
        // Visited and fed yesterday: nothing lost.
        Assert.Equal(105_000, PondCatalog.SettleWeight(105_000, yesterday, yesterday, Today));
        // Visited yesterday without a meal: 1% of the 100 kg gained.
        Assert.Equal(104_000, PondCatalog.SettleWeight(105_000, yesterday, null, Today));
        // Fed, then away for one more day: 2% of the gain for the away day.
        Assert.Equal(103_000, PondCatalog.SettleWeight(105_000, Today.AddDays(-2), Today.AddDays(-2), Today));
        Assert.Equal(105_000, PondCatalog.SettleWeight(105_000, Today, null, Today));
        Assert.Equal(PondCatalog.StartWeightGrams, PondCatalog.SettleWeight(5_200, Today.AddDays(-400), null, Today));
    }

    [Fact]
    public void SettleWeight_AWeekAway_CostsLessThanAQuarterOfTheGain()
    {
        var settled = PondCatalog.SettleWeight(105_000, Today.AddDays(-7), Today.AddDays(-7), Today);
        Assert.InRange(settled, 5_000 + 75_000, 5_000 + 90_000);
    }

    [Fact]
    public void DailyBurn_IsZeroOnceFedToday()
    {
        Assert.Equal(0, PondCatalog.DailyBurnGrams(105_000, fedToday: true));
        Assert.Equal(1_000, PondCatalog.DailyBurnGrams(105_000, fedToday: false));
    }

    [Fact]
    public void FoodGrowth_GivesLessToBiggerDolphins()
    {
        Assert.Equal(5_500, PondCatalog.FoodGrowth(5_500, 0));
        Assert.Equal(2_750, PondCatalog.FoodGrowth(5_500, PondCatalog.HalfEfficiencyGrams));
        Assert.Equal(50, PondCatalog.FoodEfficiencyPercent(PondCatalog.HalfEfficiencyGrams));
    }

    [Fact]
    public void Economy_DailyFeedingNeverLosesWeight_AndGrowthSlowsDown()
    {
        var weight = PondCatalog.StartWeightGrams;
        var day = Today;
        var fish = PondCatalog.Find("fish_snack")!;
        var firstWeek = 0;
        for (var i = 0; i < 200; i++)
        {
            var before = weight;
            weight = PondCatalog.SettleWeight(weight, day, day, day.AddDays(1));
            Assert.Equal(before, weight);
            day = day.AddDays(1);
            for (var spent = 0; spent + fish.Price <= 100; spent += fish.Price)
                weight += PondCatalog.FoodGrowth(fish.GrowthGrams, weight);
            if (i == 6) firstWeek = weight - PondCatalog.StartWeightGrams;
        }
        var lastWeekGain = weight - PondCatalog.SettleWeight(weight, day, day, day);
        Assert.True(weight > firstWeek);
        Assert.True(PondCatalog.FoodGrowth(fish.GrowthGrams, weight) < PondCatalog.FoodGrowth(fish.GrowthGrams, PondCatalog.StartWeightGrams));
        Assert.Equal(0, lastWeekGain);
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
