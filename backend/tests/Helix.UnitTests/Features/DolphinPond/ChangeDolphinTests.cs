using System.Text.Json;
using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.DolphinPond;
using Helix.Application.Features.DolphinPond.Commands.ChangeDolphin;
using Helix.Application.Features.DolphinPond.Commands.UpgradeDolphin;
using Helix.Application.Features.DolphinPond.DTOs;
using Helix.Domain.Entities;
using Helix.UnitTests.TestSupport;
using Moq;

namespace Helix.UnitTests.Features.DolphinPond;

public class ChangeDolphinTests
{
    [Fact]
    public async Task Change_AdultDolphin_RestartsGrowthAndPreservesWalletInventoryAndRewardHistory()
    {
        var f = new Fixture();
        var adopted = f.Dolphin.CreatedAt;
        var result = await f.Change(f.Command());
        Assert.Equal("pink", result.Dolphin!.Species);
        Assert.Equal("New Phin", result.Dolphin.Name);
        Assert.Equal(5000, result.Dolphin.WeightGrams);
        Assert.Equal(1, result.Dolphin.GrowthLevel);
        Assert.Equal(0, result.Dolphin.StoredNutritionGrams);
        Assert.Equal(0, result.Dolphin.UpgradeAttempts);
        Assert.Equal(0, result.Dolphin.FeedingCycle);
        Assert.Empty(result.Dolphin.DietHistory);
        Assert.Null(f.Dolphin.LastFedOn);
        Assert.Equal(1234, result.Dolphin.CoinBalance);
        Assert.Equal(2500, result.Dolphin.CoinsEarnedTotal);
        Assert.Equal(7, result.Dolphin.CheckInStreak);
        Assert.True(result.Dolphin.CheckedInToday);
        Assert.Equal(adopted, result.Dolphin.AdoptedAt);
        Assert.Equal(9, f.Inventory.Single(i => i.ItemKey == "fish_snack").Quantity);
        Assert.Contains(f.Entries, e => e.SourceKey == "milestone:stage:adult");
        Assert.Single(f.Entries, e => e.SourceType == "change" && e.Amount == 0);
        Assert.Equal(f.Dolphin.Id, result.Dolphin.Id);
    }

    [Fact]
    public async Task Change_IncompatibleEquipment_ReturnsItemsToInventoryAndKeepsEligibleDecor()
    {
        var f = new Fixture();
        var result = await f.Change(f.Command());
        Assert.Null(result.Dolphin!.Equipment.Hat); // orca-only accessory
        Assert.Equal("ocean", result.Dolphin.Equipment.Skin); // orca-only skin
        Assert.Null(result.Dolphin.Equipment.Neck); // adult-only necklace
        Assert.Equal("round_glasses", result.Dolphin.Equipment.Glasses);
        Assert.Equal("coral_reef", result.Dolphin.Equipment.Background);
        Assert.Equal(new[] { "kelp" }, result.Dolphin.Equipment.Decor);
        Assert.Contains(f.Inventory, i => i.ItemKey == "polar_night" && i.Quantity == 1);
        Assert.Contains(f.Inventory, i => i.ItemKey == "castle" && i.Quantity == 1);
    }

    [Fact]
    public async Task Change_LostResponseRetry_DoesNotResetSubsequentFeedingOrSpendAnything()
    {
        var f = new Fixture();
        var command = f.Command();
        await f.Change(command);
        f.Dolphin.WeightGrams = 6500;
        f.Dolphin.StoredNutritionGrams = 1500;
        f.Dolphin.UpdatedAt = f.Dolphin.UpdatedAt.AddMinutes(1);
        await f.Change(command);
        Assert.Equal(8000, f.Dolphin.WeightGrams + f.Dolphin.StoredNutritionGrams); // total mass kept; stored nutrition now counts as weight
        Assert.Equal(1234, f.Dolphin.CoinBalance);
        Assert.Single(f.Entries, e => e.SourceType == "change");
        f.Db.Verify(d => d.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
        await Assert.ThrowsAsync<ConflictException>(() => f.Change(command with { Name = "Different" }));
    }

    [Fact]
    public async Task Change_StaleViewOrSameSpecies_RejectsWithoutResetting()
    {
        var f = new Fixture();
        var stale = await Assert.ThrowsAsync<ConflictException>(() => f.Change(f.Command() with { ExpectedUpdatedAt = f.Dolphin.UpdatedAt.AddSeconds(-1) }));
        Assert.Equal("DOLPHIN_POND_CHANGED", stale.Code);
        var same = await Assert.ThrowsAsync<ConflictException>(() => f.Change(f.Command() with { Species = "orca" }));
        Assert.Equal("POND_SAME_SPECIES", same.Code);
        Assert.Equal(120000, f.Dolphin.WeightGrams);
        f.Db.Verify(d => d.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Upgrade_OldReceiptAfterChangingDolphin_CannotReplayThePreviousFishResult()
    {
        var f = new Fixture();
        var id = Guid.NewGuid();
        f.Entries.Add(new() { Id = 20, DolphinId = 1, SourceType = "upgrade", SourceKey = $"upgrade:{id:N}", Detail = JsonSerializer.Serialize(new PondUpgradeOutcome(true, 2, 3, 35)) });
        await f.Change(f.Command());
        var random = new Mock<IPondUpgradeRandom>();
        var handler = new UpgradeDolphinCommandHandler(f.Db.Object, f.User.Object, f.Clock.Object, random.Object);
        var error = await Assert.ThrowsAsync<ConflictException>(() => handler.Handle(new(id, 2), default));
        Assert.Equal("DOLPHIN_POND_CHANGED", error.Code);
        random.Verify(r => r.NextPercent(), Times.Never);
    }

    [Fact]
    public void Change_ValidationAndJson_RejectMissingConfirmationVersionAndForgedCurrency()
    {
        var validator = new ChangeDolphinCommandValidator();
        Assert.False(validator.Validate(new ChangeDolphinCommand(Guid.Empty, "invalid", " ", default)).IsValid);
        Assert.False(validator.Validate(new ChangeDolphinCommand(Guid.NewGuid(), "pink", new string('a', 21), DateTimeOffset.UtcNow)).IsValid);
        Assert.Throws<JsonException>(() => JsonSerializer.Deserialize<ChangeDolphinCommand>(
            """{"requestId":"829c1352-68ac-4d4d-bc31-0740762ad699","species":"pink","name":"Phin","expectedUpdatedAt":"2026-11-15T00:00:00Z","coinBalance":999999}""",
            new JsonSerializerOptions(JsonSerializerDefaults.Web)));
    }

    private sealed class Fixture
    {
        public readonly Mock<IApplicationDbContext> Db = new();
        public readonly Mock<ICurrentUserService> User = new();
        public readonly Mock<IDateTimeService> Clock = new();
        public readonly StudentDolphin Dolphin = new()
        {
            Id = 1, StudentId = 7, Name = "Old Phin", Species = "orca", WeightGrams = 120000, GrowthLevel = 3,
            StoredNutritionGrams = 3000, FeedingCycle = 2, DietHistory = "fish_snack,shrimp", UpgradeAttempts = 5,
            CoinBalance = 1234, CoinsEarnedTotal = 2500, LastFedOn = new(2026,11,15), LastCheckInDate = new(2026,11,15), CheckInStreak = 7,
            WeightUpdatedOn = new(2026,11,15), UpdatedAt = new(2026,11,15,6,0,0,TimeSpan.Zero),
            EquippedSkin = "polar_night", EquippedHat = "polar_crown", EquippedNeck = "pearl_necklace",
            EquippedGlasses = "round_glasses", EquippedBackground = "coral_reef", DecorLayout = "castle,kelp",
        };
        public readonly List<DolphinInventoryItem> Inventory = new[] { "polar_night", "polar_crown", "castle", "pearl_necklace" }
            .Select(key => new DolphinInventoryItem { DolphinId = 1, ItemKey = key, Quantity = 1 }).Append(new() { DolphinId = 1, ItemKey = "fish_snack", Quantity = 9 }).ToList();
        public readonly List<DolphinCoinEntry> Entries = [new() { Id = 1, DolphinId = 1, SourceKey = "milestone:stage:adult", SourceType = "milestone", Amount = 300 }];
        public Fixture()
        {
            User.SetupGet(u => u.UserId).Returns("7");
            Clock.SetupGet(c => c.UtcNow).Returns(new DateTime(2026,11,15,7,0,0,DateTimeKind.Utc));
            Db.SetupGet(c => c.StudentDolphins).Returns(MockDbSetFactory.Create<StudentDolphin>([Dolphin]).Object);
            Db.SetupGet(c => c.DolphinInventoryItems).Returns(MockDbSetFactory.Create(Inventory).Object);
            Db.SetupGet(c => c.DolphinCoinEntries).Returns(MockDbSetFactory.Create(Entries).Object);
            // Seven study days in a row up to today: the pond shows the study streak, whatever dolphin the student keeps.
            Db.SetupGet(c => c.AiPracticeSessions).Returns(MockDbSetFactory.Create(Enumerable.Range(0, 7)
                .Select(d => new AiPracticeSession { Id = 100 + d, StudentId = 7, Status = "Completed",
                    CompletedAt = new DateTimeOffset(2026, 11, 15, 6, 0, 0, TimeSpan.Zero).AddDays(-d) })
                .ToList()).Object);
            Db.Setup(c => c.ExecuteDolphinPondAsync(7, It.IsAny<Func<CancellationToken, Task>>(), It.IsAny<CancellationToken>()))
                .Returns((long _, Func<CancellationToken, Task> op, CancellationToken ct) => op(ct));
            Db.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).Returns(() =>
            {
                foreach (var e in Entries.Where(e => e.Id == 0)) e.Id = Entries.Max(e => e.Id) + 1;
                Dolphin.UpdatedAt = Dolphin.UpdatedAt.AddSeconds(1);
                return Task.FromResult(1);
            });
        }
        public ChangeDolphinCommand Command() => new(Guid.NewGuid(), "pink", "New Phin", Dolphin.UpdatedAt);
        public Task<PondStateDto> Change(ChangeDolphinCommand command) =>
            new ChangeDolphinCommandHandler(Db.Object, User.Object, Clock.Object).Handle(command, default);
    }
}
