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
    public void Feeding_AnySpecies_AddsFoodStraightToWeight()
    {
        var dolphins = PondCatalog.Species.Select(Dolphin).ToList();
        foreach (var key in new[] { "fish_snack", "shrimp", "squid", "shrimp", "golden_fish", "fish_snack" })
        {
            foreach (var dolphin in dolphins) Feed(dolphin, key);
            Assert.Single(dolphins.Select(d => d.WeightGrams).Distinct());
            Assert.All(dolphins, d => Assert.Equal(0, d.StoredNutritionGrams));
        }
        Assert.All(dolphins, d => Assert.True(d.WeightGrams > 5000));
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
    public void Feeding_LegacyStoredNutrition_IsAddedToWeightWithTheMeal()
    {
        var dolphin = Dolphin("orca");
        dolphin.StoredNutritionGrams = 3000;
        var meal = Feed(dolphin, "fish_snack");
        Assert.Equal(5000 + 3000 + meal.NutritionAddedGrams, dolphin.WeightGrams);
        Assert.Equal(0, dolphin.StoredNutritionGrams);
    }

    [Theory]
    [InlineData("bottlenose")]
    [InlineData("irrawaddy")]
    [InlineData("pink")]
    [InlineData("spinner")]
    [InlineData("orca")]
    public void Feeding_AtTheWeightGate_StopsExactlyAtTheGate(string species)
    {
        var dolphin = Dolphin(species);
        dolphin.WeightGrams = 19_999;
        Feed(dolphin, "golden_fish");
        Assert.Equal(20_000, dolphin.WeightGrams);
        Assert.Equal(0, dolphin.StoredNutritionGrams);
        Assert.Equal(1, dolphin.GrowthLevel);
    }

    [Fact]
    public void Settle_LegacyStoredNutrition_CountsAsWeight()
    {
        var stored = Dolphin("pink"); stored.StoredNutritionGrams = 5000;
        PondStateReader.Settle(stored, Today.AddDays(1));
        // 10 kg total, 5 kg gained; a visit without a meal costs 1% of the gain.
        Assert.Equal(9950, stored.WeightGrams);
        Assert.Equal(0, stored.StoredNutritionGrams);
    }

    [Fact]
    public async Task Feed_GrowsImmediately_AndNoDigestStepRemains()
    {
        var f = new Fixture("hector");
        await new BuyPondItemCommandHandler(f.Db.Object, f.User.Object, f.Clock.Object).Handle(new("golden_fish"), default);
        var state = await new FeedDolphinCommandHandler(f.Db.Object, f.User.Object, f.Clock.Object).Handle(new("golden_fish"), default);
        Assert.Equal(9889, state.Dolphin!.WeightGrams);
        Assert.Equal(0, state.Dolphin.StoredNutritionGrams);
        Assert.Equal(910, f.Dolphin.CoinBalance);
        var error = await Assert.ThrowsAsync<ConflictException>(() =>
            new DigestPondMealCommandHandler(f.Db.Object, f.User.Object, f.Clock.Object).Handle(new(), default));
        Assert.Equal("POND_DIGEST_UNAVAILABLE", error.Code);
    }

    [Fact]
    public async Task Digest_IsRejectedWithoutSaving()
    {
        var f = new Fixture("orca"); f.Dolphin.StoredNutritionGrams = 4000;
        await Assert.ThrowsAsync<ConflictException>(() => new DigestPondMealCommandHandler(f.Db.Object, f.User.Object, f.Clock.Object).Handle(new(), default));
        f.Db.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Standings_LegacyStoredNutrition_CountsAsWeight()
    {
        var f = new Fixture("pink");
        f.Dolphin.StoredNutritionGrams = 5000;
        var direct = Dolphin("bottlenose"); direct.Id = 2; direct.StudentId = 8; direct.WeightGrams = 10_000;
        direct.RankScore = PondCatalog.RankScore(direct);
        f.Dolphin.RankScore = PondCatalog.RankScore(f.Dolphin);
        f.Db.SetupGet(c => c.StudentDolphins).Returns(MockDbSetFactory.Create<StudentDolphin>([direct, f.Dolphin]).Object);
        var standings = await PondStateReader.TopStandingsAsync(f.Db.Object, Today, 10, default);
        Assert.Equal(1, standings[0].DolphinId);
        Assert.Equal(10_000, standings[0].WeightGrams);
        Assert.Equal(0, standings[0].StoredNutritionGrams);
    }

    [Fact]
    public async Task Standings_PreserveFedDayWeight_WhenProjectingTheLeaderboard()
    {
        var f = new Fixture("pink");
        f.Dolphin.WeightGrams = 15_000;
        f.Dolphin.WeightUpdatedOn = Today.AddDays(-1);
        f.Dolphin.LastFedOn = f.Dolphin.WeightUpdatedOn;
        var standings = await PondStateReader.TopStandingsAsync(f.Db.Object, Today, 10, default);
        Assert.Equal(15_000, Assert.Single(standings).WeightGrams);

        f.Dolphin.LastFedOn = null;
        standings = await PondStateReader.TopStandingsAsync(f.Db.Object, Today, 10, default);
        Assert.Equal(14_900, Assert.Single(standings).WeightGrams);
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

        Assert.Equal(4, await PondStateReader.RankAsync(f.Db.Object, me, Today, default));
        var top = await PondStateReader.TopStandingsAsync(f.Db.Object, Today, 3, default);
        Assert.Equal(new long[] { 10, 11, 5 }, top.Select(s => s.DolphinId));
    }

    [Fact]
    public async Task Rank_UsesCurrentMassBeforeTomorrowUpkeep()
    {
        var f = new Fixture("pink");
        var heavier = f.Dolphin;
        heavier.WeightGrams = 20_000;
        heavier.LastFedOn = null;
        heavier.RankScore = PondCatalog.RankScore(heavier);
        var fed = Dolphin("orca"); fed.Id = 2; fed.StudentId = 8;
        fed.WeightGrams = 19_900; fed.LastFedOn = Today;
        fed.RankScore = PondCatalog.RankScore(fed);
        f.Db.SetupGet(c => c.StudentDolphins).Returns(MockDbSetFactory.Create<StudentDolphin>([fed, heavier]).Object);
        var top = await PondStateReader.TopStandingsAsync(f.Db.Object, Today, 10, default);
        Assert.Equal(heavier.Id, top[0].DolphinId);
        Assert.Equal(1, await PondStateReader.RankAsync(f.Db.Object, heavier, Today, default));
        Assert.Equal(2, await PondStateReader.RankAsync(f.Db.Object, fed, Today, default));
        // Tomorrow's 1% upkeep makes the fed dolphin genuinely heavier.
        top = await PondStateReader.TopStandingsAsync(f.Db.Object, Today.AddDays(1), 10, default);
        Assert.Equal(fed.Id, top[0].DolphinId);
    }

    [Fact]
    public async Task Rank_EqualRoundedWeight_FallsBackToCoinsThenAge()
    {
        var f = new Fixture("bottlenose");
        // Settled yesterday without a meal: 10,101 g becomes 5,000 + round(5,101 * 0.99) = 10,050 g today.
        var stale = Dolphin("bottlenose"); stale.Id = 10; stale.StudentId = 20; stale.WeightGrams = 10_101;
        stale.WeightUpdatedOn = Today.AddDays(-1); stale.CoinsEarnedTotal = 100;
        stale.RankScore = PondCatalog.RankScore(stale);
        var fresh = Dolphin("bottlenose"); fresh.Id = 11; fresh.StudentId = 21; fresh.WeightGrams = 10_050;
        fresh.WeightUpdatedOn = Today; fresh.CoinsEarnedTotal = 500;
        fresh.RankScore = PondCatalog.RankScore(fresh);
        Assert.Equal(PondCatalog.SettledMass(stale, Today).Weight, PondCatalog.SettledMass(fresh, Today).Weight);
        f.Db.SetupGet(c => c.StudentDolphins).Returns(MockDbSetFactory.Create<StudentDolphin>([stale, fresh]).Object);

        Assert.Equal(1, await PondStateReader.RankAsync(f.Db.Object, fresh, Today, default));
        Assert.Equal(2, await PondStateReader.RankAsync(f.Db.Object, stale, Today, default));
        var top = await PondStateReader.TopStandingsAsync(f.Db.Object, Today, 10, default);
        Assert.Equal(new long[] { 11, 10 }, top.Select(t => t.DolphinId));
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
