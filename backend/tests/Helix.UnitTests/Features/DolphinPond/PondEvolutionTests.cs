using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.DolphinPond;
using Helix.Application.Features.DolphinPond.Commands.BuyPondItem;
using Helix.Application.Features.DolphinPond.Commands.FeedDolphin;
using Helix.Application.Features.DolphinPond.Commands.EquipPondItem;
using Helix.Application.Features.DolphinPond.Commands.UpgradeDolphin;
using Helix.Domain.Entities;
using Helix.UnitTests.TestSupport;
using Moq;

namespace Helix.UnitTests.Features.DolphinPond;

public class PondEvolutionTests
{
    [Theory]
    [InlineData(1, 20_000, 50)]
    [InlineData(2, 60_000, 35)]
    [InlineData(3, 150_000, 15)]
    [InlineData(4, 220_000, 3)]
    public void NextUpgrade_ConfirmedLevels_HasExactWeightAndChance(int level, int weight, int chance)
    {
        var rule = PondCatalog.NextUpgrade(new StudentDolphin { GrowthLevel = level });
        Assert.Equal(weight, rule!.WeightGrams);
        Assert.Equal(chance, rule.SuccessPercent);
        Assert.Equal(chance, Enumerable.Range(0, 100).Count(roll => PondCatalog.UpgradeSucceeded(rule, roll)));
        Assert.False(PondCatalog.UpgradeSucceeded(rule, -1));
        Assert.False(PondCatalog.UpgradeSucceeded(rule, 100));
    }

    [Fact]
    public void Settle_LegacyDolphin_PreservesUnlockedLevelAfterDailyWeightLoss()
    {
        var dolphin = new StudentDolphin { WeightGrams = 60_000, WeightUpdatedOn = new(2026, 11, 13) };
        PondStateReader.Settle(dolphin, new(2026, 11, 14));
        Assert.Equal(3, dolphin.GrowthLevel);
        Assert.Equal("adult", PondCatalog.Stage(dolphin));
        Assert.True(dolphin.WeightGrams < 60_000);
    }

    [Fact]
    public void CanUse_SpeciesExclusiveItem_OnlyMatchingSpeciesCanEquip()
    {
        Assert.Equal(6, PondCatalog.SpeciesProfiles.Select(p => p.SignatureSkin).Distinct().Count());
        Assert.Equal(6, PondCatalog.SpeciesProfiles.Select(p => p.SignatureAccessory).Distinct().Count());
        foreach (var profile in PondCatalog.SpeciesProfiles)
        foreach (var key in new[] { profile.SignatureSkin, profile.SignatureAccessory })
        {
            var item = PondCatalog.Find(key)!;
            Assert.True(PondCatalog.CanUse(item, new() { Species = profile.Key, GrowthLevel = 1 }));
            Assert.False(PondCatalog.CanUse(item, new() { Species = "other", GrowthLevel = 5 }));
        }
        Assert.Equal(6, PondCatalog.SpeciesProfiles.Select(p => p.GrowthStyle).Distinct().Count());
    }

    [Theory]
    [InlineData(0, true)]
    [InlineData(49, true)]
    [InlineData(50, false)]
    [InlineData(99, false)]
    public async Task Upgrade_ValidAttempt_ConsumesMaterialsAndPersistsActualResult(int roll, bool success)
    {
        var f = new Fixture(roll);
        var result = await f.Upgrade().Handle(new(Guid.NewGuid(), 1), default);
        Assert.Equal(success, result.Outcome.Success);
        Assert.Equal(success ? 2 : 1, f.Dolphin.GrowthLevel);
        Assert.Equal(20_000, f.Dolphin.WeightGrams);
        Assert.Equal(1000, f.Dolphin.CoinBalance);
        Assert.Equal(0, f.Inventory.Single().Quantity);
        Assert.Equal(1, f.Dolphin.UpgradeAttempts);
        Assert.Single(f.Entries);
        f.Db.Verify(d => d.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    [Theory]
    [InlineData(0)]
    [InlineData(99)]
    public async Task Upgrade_RetrySameRequest_ReturnsSameResultWithoutAnotherRollOrCharge(int roll)
    {
        var f = new Fixture(roll);
        var command = new UpgradeDolphinCommand(Guid.NewGuid(), 1);
        var first = await f.Upgrade().Handle(command, default);
        var second = await f.Upgrade().Handle(command, default);
        Assert.Equal(first.Outcome, second.Outcome);
        Assert.Equal(0, f.Inventory.Single().Quantity);
        Assert.Single(f.Entries);
        f.Random.Verify(r => r.NextPercent(), Times.Once);
        f.Db.Verify(d => d.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    [Theory]
    [InlineData(19_999, 3, 1, "POND_UPGRADE_WEIGHT")]
    [InlineData(20_000, 2, 1, "POND_UPGRADE_MATERIALS")]
    [InlineData(20_000, 3, 2, "DOLPHIN_POND_CHANGED")]
    public async Task Upgrade_UnmetRequirement_DoesNotSpendOrRoll(int weight, int quantity, int expectedLevel, string code)
    {
        var f = new Fixture(0);
        f.Dolphin.WeightGrams = weight;
        f.Inventory[0].Quantity = quantity;
        var exception = await Assert.ThrowsAsync<ConflictException>(() => f.Upgrade().Handle(new(Guid.NewGuid(), expectedLevel), default));
        Assert.Equal(code, exception.Code);
        Assert.Equal(quantity, f.Inventory[0].Quantity);
        Assert.Empty(f.Entries);
        Assert.Equal(1, f.Dolphin.GrowthLevel);
        f.Random.Verify(r => r.NextPercent(), Times.Never);
        f.Db.Verify(d => d.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Feed_CrossesWeightCap_StopsAtCapAndKeepsLevelUntilUpgrade()
    {
        var f = new Fixture(0);
        f.Dolphin.WeightGrams = 19_999;
        f.Inventory.Add(new DolphinInventoryItem { DolphinId = 1, ItemKey = "golden_fish", Quantity = 1 });
        await f.Buy().Handle(new("golden_fish"), default);
        Assert.Equal(19_999, f.Dolphin.WeightGrams);
        var feed = new FeedDolphinCommandHandler(f.Db.Object, f.User.Object, f.Clock.Object);
        await feed.Handle(new("golden_fish"), default);
        Assert.Equal(20_000, f.Dolphin.WeightGrams);
        Assert.Equal(1, f.Dolphin.GrowthLevel);
        Assert.Equal(910, f.Dolphin.CoinBalance);
        var exception = await Assert.ThrowsAsync<ConflictException>(() => feed.Handle(new("golden_fish"), default));
        Assert.Equal("POND_UPGRADE_REQUIRED", exception.Code);
        Assert.Equal(910, f.Dolphin.CoinBalance);
        Assert.Single(f.Entries);
    }

    [Fact]
    public async Task Buy_MaterialCanStack_AndFullStackDoesNotSpend()
    {
        var f = new Fixture(0);
        await f.Buy().Handle(new("sea_pearl"), default);
        Assert.Equal(4, f.Inventory[0].Quantity);
        Assert.Single(f.Inventory);
        f.Inventory[0].Quantity = 999;
        var exception = await Assert.ThrowsAsync<ConflictException>(() => f.Buy().Handle(new("sea_pearl"), default));
        Assert.Equal("POND_MATERIAL_FULL", exception.Code);
        Assert.Equal(965, f.Dolphin.CoinBalance);
    }

    [Theory]
    [InlineData("sea_pearl", 10)]
    [InlineData("reef_crystal", 5)]
    [InlineData("ocean_core", 3)]
    [InlineData("golden_fish", 5)]
    public async Task Buy_BulkStackableItem_ChargesTotalAndSavesOnePurchase(string key, int quantity)
    {
        var f = new Fixture(0);
        var before = f.Inventory.SingleOrDefault(i => i.ItemKey == key)?.Quantity ?? 0;
        var unitPrice = PondCatalog.PriceOn(PondCatalog.Find(key)!, PondCatalog.DailyDeals(new(2026, 11, 14)));
        var state = await f.Buy().Handle(new(key, quantity), default);
        Assert.Equal(before + quantity, f.Inventory.Single(i => i.ItemKey == key).Quantity);
        Assert.Equal(1000 - unitPrice * quantity, state.Dolphin!.CoinBalance);
        Assert.Equal(-unitPrice * quantity, Assert.Single(f.Entries).Amount);
        f.Db.Verify(d => d.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    [Theory]
    [InlineData(990, 10, 1000, "POND_MATERIAL_FULL")]
    [InlineData(3, 10, 100, "POND_NOT_ENOUGH_COINS")]
    public async Task Buy_BulkRequirementFails_DoesNotSaveOrSpend(int owned, int quantity, int balance, string code)
    {
        var f = new Fixture(0);
        f.Inventory[0].Quantity = owned;
        f.Dolphin.CoinBalance = balance;
        var error = await Assert.ThrowsAsync<ConflictException>(() => f.Buy().Handle(new("sea_pearl", quantity), default));
        Assert.Equal(code, error.Code);
        Assert.Equal(balance, f.Dolphin.CoinBalance);
        Assert.Equal(owned, f.Inventory[0].Quantity);
        Assert.Empty(f.Entries);
        f.Db.Verify(d => d.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Buy_BulkReachesExactStackLimit_IsAccepted()
    {
        var f = new Fixture(0);
        f.Inventory[0].Quantity = 990;
        await f.Buy().Handle(new("sea_pearl", 9), default);
        Assert.Equal(999, f.Inventory[0].Quantity);
    }

    [Theory]
    [InlineData("sea_pearl", 0, false)]
    [InlineData("sea_pearl", -1, false)]
    [InlineData("sea_pearl", 1000, false)]
    [InlineData("sea_pearl", 999, true)]
    [InlineData("sailor_cap", 2, false)]
    [InlineData("golden_fish", 2, true)]
    [InlineData("golden_fish", 99, true)]
    [InlineData("golden_fish", 100, false)]
    [InlineData("sea_pearl", 1, true)]
    public async Task Buy_QuantityValidation_RejectsInvalidAndNonStackableBatches(string key, int quantity, bool valid)
    {
        var result = await new BuyPondItemCommandValidator().ValidateAsync(new BuyPondItemCommand(key, quantity));
        Assert.Equal(valid, result.IsValid);
    }

    [Theory]
    [InlineData(0, false)]
    [InlineData(1, true)]
    [InlineData(4, true)]
    [InlineData(5, false)]
    public async Task Validate_OnlyFourBreakthroughRequests_AreAccepted(int level, bool valid)
    {
        var result = await new UpgradeDolphinCommandValidator().ValidateAsync(new UpgradeDolphinCommand(Guid.NewGuid(), level));
        Assert.Equal(valid, result.IsValid);
    }

    [Fact]
    public async Task Equip_AllOwnedDecorations_PersistsTogetherAndCanRemoveOne()
    {
        var f = new Fixture(0);
        f.Dolphin.GrowthLevel = 5;
        var keys = PondCatalog.Items.Where(i => i.Category == PondItemCategory.Decor).Select(i => i.Key).ToArray();
        f.Inventory.AddRange(keys.Select(key => new DolphinInventoryItem { DolphinId = f.Dolphin.Id, ItemKey = key, Quantity = 1 }));
        var handler = new EquipPondItemCommandHandler(f.Db.Object, f.User.Object, f.Clock.Object);
        foreach (var key in keys)
            await handler.Handle(new("decor", key), default);

        Assert.Equal(keys, PondCatalog.ParseDecor(f.Dolphin.DecorLayout));
        Assert.True(f.Dolphin.DecorLayout.Length <= 600);
        var state = await handler.Handle(new("decor", "kelp"), default);
        Assert.Equal(keys.Where(key => key != "kelp"), state.Dolphin!.Equipment.Decor);
        await handler.Handle(new("decor", "kelp"), default);
        Assert.Equal(keys.Length, PondCatalog.ParseDecor(f.Dolphin.DecorLayout).Distinct().Count());
    }

    [Theory]
    [InlineData("seagrass", false, "POND_ITEM_NOT_OWNED")]
    [InlineData("castle", true, "POND_ITEM_LOCKED")]
    public async Task Equip_InvalidDecoration_RejectsWithoutChangingExistingLayout(string key, bool owned, string code)
    {
        var f = new Fixture(0);
        f.Dolphin.DecorLayout = "kelp";
        if (owned) f.Inventory.Add(new() { DolphinId = f.Dolphin.Id, ItemKey = key, Quantity = 1 });
        var handler = new EquipPondItemCommandHandler(f.Db.Object, f.User.Object, f.Clock.Object);
        var error = await Assert.ThrowsAsync<ConflictException>(() => handler.Handle(new("decor", key), default));
        Assert.Equal(code, error.Code);
        Assert.Equal("kelp", f.Dolphin.DecorLayout);
        f.Db.Verify(db => db.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    private sealed class Fixture
    {
        public readonly Mock<IApplicationDbContext> Db = new();
        public readonly Mock<ICurrentUserService> User = new();
        public readonly Mock<IDateTimeService> Clock = new();
        public readonly Mock<IPondUpgradeRandom> Random = new();
        public readonly StudentDolphin Dolphin = new() { Id = 1, StudentId = 7, Species = "bottlenose", Name = "Phin", WeightGrams = 20_000, GrowthLevel = 1, CoinBalance = 1000, WeightUpdatedOn = new(2026, 11, 14) };
        public readonly List<DolphinInventoryItem> Inventory = [new() { DolphinId = 1, ItemKey = "sea_pearl", Quantity = 3 }];
        public readonly List<DolphinCoinEntry> Entries = [];

        public Fixture(int roll)
        {
            User.SetupGet(u => u.UserId).Returns("7");
            Clock.SetupGet(c => c.UtcNow).Returns(new DateTime(2026, 11, 14, 4, 0, 0, DateTimeKind.Utc));
            Random.Setup(r => r.NextPercent()).Returns(roll);
            Db.SetupGet(d => d.StudentDolphins).Returns(MockDbSetFactory.Create<StudentDolphin>([Dolphin]).Object);
            Db.SetupGet(d => d.DolphinInventoryItems).Returns(MockDbSetFactory.Create(Inventory).Object);
            Db.SetupGet(d => d.DolphinCoinEntries).Returns(MockDbSetFactory.Create(Entries).Object);
            Db.Setup(d => d.ExecuteDolphinPondAsync(7, It.IsAny<Func<CancellationToken, Task>>(), It.IsAny<CancellationToken>()))
                .Returns((long _, Func<CancellationToken, Task> operation, CancellationToken token) => operation(token));
            Db.Setup(d => d.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);
        }

        public UpgradeDolphinCommandHandler Upgrade() => new(Db.Object, User.Object, Clock.Object, Random.Object);
        public BuyPondItemCommandHandler Buy() => new(Db.Object, User.Object, Clock.Object);
    }
}
