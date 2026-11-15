using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.DolphinPond;
using Helix.Application.Features.DolphinPond.Commands.BuyPondItem;
using Helix.Application.Features.DolphinPond.Commands.FeedDolphin;
using Helix.Application.Features.DolphinPond.Commands.DigestPondMeal;
using Helix.Domain.Entities;
using Helix.UnitTests.TestSupport;
using Helix.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Moq;

namespace Helix.UnitTests.Features.DolphinPond;

public class PondFeedingTests
{
    private static readonly DateOnly Today = new(2026, 11, 14);
    private static StudentDolphin Dolphin(string species) => new()
    {
        Id = 1, StudentId = 7, Species = species, Name = "Phin", WeightGrams = 5000,
        GrowthLevel = 1, WeightUpdatedOn = Today, CoinBalance = 1000,
    };
    private static PondMeal Feed(StudentDolphin dolphin, string key)
    {
        var meal = PondCatalog.PlanMeal(dolphin, PondCatalog.Find(key)!);
        PondCatalog.ApplyMeal(dolphin, meal);
        return meal;
    }

    [Fact]
    public void Feeding_SameFoodSequence_AllSpeciesRetainEqualTotalNutrition()
    {
        var dolphins = PondCatalog.Species.Select(Dolphin).ToList();
        foreach (var key in new[] { "fish_snack", "shrimp", "squid", "shrimp", "golden_fish", "fish_snack" })
        {
            foreach (var dolphin in dolphins) Feed(dolphin, key);
            Assert.Single(dolphins.Select(PondCatalog.NutritionWeight).Distinct());
            Assert.All(dolphins, d => Assert.InRange(PondCatalog.NutritionWeight(d), 5000, 20_000));
        }
        Assert.True(dolphins.Select(d => d.WeightGrams).Distinct().Count() > 1);
    }

    [Fact]
    public void Bottlenose_EachMeal_GrowsImmediately()
    {
        var dolphin = Dolphin("bottlenose");
        var meal = Feed(dolphin, "golden_fish");
        Assert.Equal(4889, meal.NutritionAddedGrams);
        Assert.Equal(9889, dolphin.WeightGrams);
        Assert.Equal(0, dolphin.StoredNutritionGrams);
    }

    [Fact]
    public void Irrawaddy_RepeatsKeepNutrition_ThreeDistinctFoodsReleaseIt()
    {
        var dolphin = Dolphin("irrawaddy");
        Feed(dolphin, "fish_snack");
        Feed(dolphin, "fish_snack");
        Assert.Equal(5000, dolphin.WeightGrams);
        Assert.Equal("fish_snack", dolphin.DietHistory);
        Feed(dolphin, "shrimp");
        Assert.Equal(5000, dolphin.WeightGrams);
        Feed(dolphin, "squid");
        Assert.True(dolphin.WeightGrams > 5000);
        Assert.Equal(0, dolphin.StoredNutritionGrams);
        Assert.Empty(dolphin.DietHistory);
    }

    [Fact]
    public void Pink_ThirdMeal_ReleasesStoredNutrition()
    {
        var dolphin = Dolphin("pink");
        Feed(dolphin, "shrimp"); Feed(dolphin, "shrimp");
        Assert.Equal(5000, dolphin.WeightGrams);
        Assert.Equal(2, dolphin.FeedingCycle);
        Feed(dolphin, "shrimp");
        Assert.True(dolphin.WeightGrams > 5000);
        Assert.Equal(0, dolphin.FeedingCycle);
        Assert.Equal(0, dolphin.StoredNutritionGrams);
    }

    [Fact]
    public void Spinner_SmallThenLarge_ReleasesNutritionWhileSamePortionStoresIt()
    {
        var dolphin = Dolphin("spinner");
        Feed(dolphin, "fish_snack"); Feed(dolphin, "shrimp");
        Assert.Equal(5000, dolphin.WeightGrams);
        Feed(dolphin, "squid");
        var weight = dolphin.WeightGrams;
        Assert.True(weight > 5000);
        Assert.Equal(0, dolphin.StoredNutritionGrams);
        Feed(dolphin, "golden_fish");
        Assert.Equal(weight, dolphin.WeightGrams);
        Assert.True(dolphin.StoredNutritionGrams > 0);
    }

    [Fact]
    public void Orca_StoredMeal_GrowsInFiveKilogramBursts()
    {
        var dolphin = Dolphin("orca");
        Feed(dolphin, "golden_fish");
        Assert.Equal(5000, dolphin.WeightGrams);
        Assert.Equal(4889, dolphin.StoredNutritionGrams);
        Feed(dolphin, "shrimp");
        Assert.Equal(10_000, dolphin.WeightGrams);
        Assert.InRange(dolphin.StoredNutritionGrams, 1, 4999);
    }

    [Theory]
    [InlineData("bottlenose")]
    [InlineData("irrawaddy")]
    [InlineData("pink")]
    [InlineData("spinner")]
    [InlineData("orca")]
    public void Feeding_PartialCycleAtWeightGate_CompletesItWithoutGettingStuck(string species)
    {
        var dolphin = Dolphin(species);
        dolphin.WeightGrams = 19_999;
        Feed(dolphin, "golden_fish");
        Assert.Equal(20_000, dolphin.WeightGrams);
        Assert.Equal(0, dolphin.StoredNutritionGrams);
        Assert.Equal(0, dolphin.FeedingCycle);
        Assert.Empty(dolphin.DietHistory);
        Assert.Equal(1, dolphin.GrowthLevel);
    }

    [Fact]
    public void DailyBurn_BodyAndStoredNutrition_UsesEqualTotalLossForAllSpecies()
    {
        var direct = Dolphin("bottlenose"); direct.WeightGrams = 10_000;
        var stored = Dolphin("pink"); stored.StoredNutritionGrams = 5000;
        PondStateReader.Settle(direct, Today.AddDays(1));
        PondStateReader.Settle(stored, Today.AddDays(1));
        Assert.Equal(PondCatalog.NutritionWeight(direct), PondCatalog.NutritionWeight(stored));
        Assert.Equal(9850, PondCatalog.NutritionWeight(stored));
        Assert.True(stored.StoredNutritionGrams < 5000);
    }

    [Fact]
    public async Task Hector_KeepEating_ConsumesStoredMealWithoutChargingAgain()
    {
        var f = new Fixture("hector");
        await new BuyPondItemCommandHandler(f.Db.Object, f.User.Object, f.Clock.Object).Handle(new("golden_fish"), default);
        Assert.Equal(5000, f.Dolphin.WeightGrams);
        var state = await new FeedDolphinCommandHandler(f.Db.Object, f.User.Object, f.Clock.Object).Handle(new("golden_fish"), default);
        Assert.Equal(5500, state.Dolphin!.WeightGrams);
        Assert.Equal(4389, state.Dolphin.StoredNutritionGrams);
        var digest = new DigestPondMealCommandHandler(f.Db.Object, f.User.Object, f.Clock.Object);
        while (f.Dolphin.StoredNutritionGrams > 0) await digest.Handle(new(), default);
        Assert.Equal(9889, f.Dolphin.WeightGrams);
        Assert.Equal(910, f.Dolphin.CoinBalance);
        Assert.Single(f.Entries);
        var error = await Assert.ThrowsAsync<ConflictException>(() => digest.Handle(new(), default));
        Assert.Equal("POND_DIGEST_UNAVAILABLE", error.Code);
    }

    [Fact]
    public async Task Digest_OtherSpecies_IsRejectedWithoutSaving()
    {
        var f = new Fixture("orca"); f.Dolphin.StoredNutritionGrams = 4000;
        await Assert.ThrowsAsync<ConflictException>(() => new DigestPondMealCommandHandler(f.Db.Object, f.User.Object, f.Clock.Object).Handle(new(), default));
        f.Db.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
        Assert.Equal(4000, f.Dolphin.StoredNutritionGrams);
    }

    [Fact]
    public async Task Standings_StoredNutrition_CountsEquallyWithBodyWeight()
    {
        var f = new Fixture("pink");
        f.Dolphin.StoredNutritionGrams = 5000;
        var direct = Dolphin("bottlenose"); direct.Id = 2; direct.StudentId = 8; direct.WeightGrams = 10_000;
        direct.RankScore = PondCatalog.RankScore(direct);
        f.Dolphin.RankScore = PondCatalog.RankScore(f.Dolphin);
        f.Db.SetupGet(c => c.StudentDolphins).Returns(MockDbSetFactory.Create<StudentDolphin>([direct, f.Dolphin]).Object);
        var standings = await PondStateReader.TopStandingsAsync(f.Db.Object, Today, 10, default);
        Assert.Equal(1, standings[0].DolphinId);
        Assert.Equal(5000, standings[0].StoredNutritionGrams);
        Assert.Equal(10_000, standings[0].WeightGrams + standings[0].StoredNutritionGrams);
    }

    [Fact]
    public void RankScore_KeepsTheSettledOrderOnEveryLaterDay()
    {
        // Heavier but stored long ago versus lighter but stored today: the order must match
        // the settled mass on the day the leaderboard is read, whichever day that is.
        var old = Dolphin("bottlenose"); old.WeightGrams = 40_000; old.WeightUpdatedOn = Today.AddDays(-30);
        var fresh = Dolphin("bottlenose"); fresh.WeightGrams = 20_000; fresh.WeightUpdatedOn = Today;
        foreach (var day in new[] { Today, Today.AddDays(5), Today.AddDays(400) })
        {
            var settledOld = PondCatalog.SettledMass(old, day);
            var settledFresh = PondCatalog.SettledMass(fresh, day);
            Assert.Equal(
                settledOld.Weight + settledOld.Stored > settledFresh.Weight + settledFresh.Stored,
                PondCatalog.RankScore(old) > PondCatalog.RankScore(fresh));
        }

        var newborn = Dolphin("bottlenose"); newborn.WeightGrams = PondCatalog.StartWeightGrams;
        Assert.Equal(0, PondCatalog.RankScore(newborn));
        Assert.True(PondCatalog.RankScore(fresh) > 0);
    }

    [Fact]
    public async Task Rank_IsCountedInTheDatabaseWithCoinAndIdTieBreaks()
    {
        var f = new Fixture("bottlenose");
        StudentDolphin Make(long id, int weight, int coins)
        {
            var d = Dolphin("bottlenose"); d.Id = id; d.StudentId = 100 + id; d.WeightGrams = weight; d.CoinsEarnedTotal = coins;
            d.RankScore = PondCatalog.RankScore(d);
            return d;
        }
        var heavy = Make(10, 30_000, 0);
        var tiedRich = Make(11, 12_000, 500);
        var me = Make(12, 12_000, 100);
        var tiedOlder = Make(5, 12_000, 100);
        var light = Make(13, 6_000, 900);
        f.Db.SetupGet(c => c.StudentDolphins).Returns(MockDbSetFactory.Create<StudentDolphin>([light, me, heavy, tiedOlder, tiedRich]).Object);

        Assert.Equal(4, await PondStateReader.RankAsync(f.Db.Object, me, default));
        var top = await PondStateReader.TopStandingsAsync(f.Db.Object, Today, 3, default);
        Assert.Equal(new long[] { 10, 11, 5 }, top.Select(s => s.DolphinId));
    }

    [Fact]
    public void Model_FeedingFields_HaveMatchingMigrationSnapshot()
    {
        using var context = new ApplicationDbContext(new DbContextOptionsBuilder<ApplicationDbContext>()
            .UseNpgsql("Host=127.0.0.1;Port=55439;Database=design_only;Username=unused;Password=unused").Options);
        Assert.False(context.Database.HasPendingModelChanges());
    }

    private sealed class Fixture
    {
        public readonly StudentDolphin Dolphin;
        public readonly List<DolphinCoinEntry> Entries = [];
        public readonly Mock<IApplicationDbContext> Db = new();
        public readonly Mock<ICurrentUserService> User = new();
        public readonly Mock<IDateTimeService> Clock = new();
        public Fixture(string species)
        {
            Dolphin = PondFeedingTests.Dolphin(species);
            User.SetupGet(u => u.UserId).Returns("7");
            Clock.SetupGet(c => c.UtcNow).Returns(new DateTime(2026, 11, 14, 4, 0, 0, DateTimeKind.Utc));
            Db.SetupGet(c => c.StudentDolphins).Returns(MockDbSetFactory.Create<StudentDolphin>([Dolphin]).Object);
            Db.SetupGet(c => c.DolphinInventoryItems).Returns(MockDbSetFactory.Create<DolphinInventoryItem>([]).Object);
            Db.SetupGet(c => c.DolphinCoinEntries).Returns(MockDbSetFactory.Create(Entries).Object);
            Db.Setup(c => c.ExecuteDolphinPondAsync(7, It.IsAny<Func<CancellationToken, Task>>(), It.IsAny<CancellationToken>()))
                .Returns((long _, Func<CancellationToken, Task> operation, CancellationToken token) => operation(token));
            Db.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);
        }
    }
}
