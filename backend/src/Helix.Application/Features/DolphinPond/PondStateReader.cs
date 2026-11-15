using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.DolphinPond.DTOs;
using Helix.Domain.Entities;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.DolphinPond;

/// <summary>A dolphin's standing by today's body weight plus stored nutrition.</summary>
public sealed record PondStanding(long DolphinId, long StudentId, int WeightGrams, int CoinsEarnedTotal, int StoredNutritionGrams = 0);

/// <summary>Reads the pond as the student sees it. Shared by the query and every command.</summary>
public static class PondStateReader
{
    public static long RequireStudentId(ICurrentUserService currentUser) =>
        long.TryParse(currentUser.UserId, out var id)
            ? id
            : throw new UnauthorizedAccessException("Invalid user id.");

    public static async Task<StudentDolphin> RequireDolphinAsync(
        IApplicationDbContext context, long studentId, CancellationToken cancellationToken) =>
        await context.StudentDolphins.FirstOrDefaultAsync(d => d.StudentId == studentId, cancellationToken)
        ?? throw new NotFoundException("Adopt a dolphin first.");

    /// <summary>Weight after the daily burn since it was last stored.</summary>
    public static int CurrentWeight(StudentDolphin d, DateOnly today) =>
        PondCatalog.SettledMass(d, today).Weight;

    /// <summary>Stores today's weight before a command changes it.</summary>
    public static void Settle(StudentDolphin d, DateOnly today)
    {
        d.GrowthLevel ??= PondCatalog.Level(d);
        var mass = PondCatalog.SettledMass(d, today);
        d.WeightGrams = mass.Weight;
        d.StoredNutritionGrams = mass.Stored;
        d.WeightUpdatedOn = today;
    }

    public static PondEquipmentDto Equipment(StudentDolphin d) =>
        new(d.EquippedHat, d.EquippedGlasses, d.EquippedNeck, d.EquippedBack, d.EquippedSkin, d.EquippedBackground,
            d.EquippedEffect, PondCatalog.ParseDecor(d.DecorLayout));

    public static PondCoinEntryDto Entry(DolphinCoinEntry e) => new(e.SourceType, e.Amount, e.Detail, e.CreatedAt);

    /// <summary>Highest combined mass first, then most coins earned, then the oldest dolphin.</summary>
    public static IOrderedQueryable<StudentDolphin> Ranked(IQueryable<StudentDolphin> dolphins) =>
        dolphins.OrderByDescending(d => d.RankScore)
            .ThenByDescending(d => d.CoinsEarnedTotal)
            .ThenBy(d => d.Id);

    /// <summary>1-based place of a stored dolphin, counted in SQL rather than by loading the school.</summary>
    public static async Task<int> RankAsync(
        IApplicationDbContext context, StudentDolphin dolphin, CancellationToken cancellationToken)
    {
        var score = dolphin.RankScore;
        var coins = dolphin.CoinsEarnedTotal;
        var id = dolphin.Id;
        return 1 + await context.StudentDolphins.AsNoTracking().CountAsync(d =>
            d.RankScore > score ||
            (d.RankScore == score && (d.CoinsEarnedTotal > coins || (d.CoinsEarnedTotal == coins && d.Id < id))),
            cancellationToken);
    }

    /// <summary>The top of the leaderboard with each dolphin's mass settled to today.</summary>
    public static async Task<List<PondStanding>> TopStandingsAsync(
        IApplicationDbContext context, DateOnly today, int take, CancellationToken cancellationToken)
    {
        var rows = await Ranked(context.StudentDolphins.AsNoTracking())
            .Take(take)
            .Select(d => new { d.Id, d.StudentId, d.WeightGrams, d.StoredNutritionGrams, d.WeightUpdatedOn, d.CoinsEarnedTotal })
            .ToListAsync(cancellationToken);
        return rows
            .Select(r =>
            {
                var mass = PondCatalog.SettledMass(new StudentDolphin { WeightGrams = r.WeightGrams,
                    StoredNutritionGrams = r.StoredNutritionGrams, WeightUpdatedOn = r.WeightUpdatedOn }, today);
                return new PondStanding(r.Id, r.StudentId, mass.Weight, r.CoinsEarnedTotal, mass.Stored);
            })
            .ToList();
    }

    public static async Task<PondStateDto> ReadAsync(
        IApplicationDbContext context, long studentId, DateOnly today, CancellationToken cancellationToken)
    {
        var dolphin = await context.StudentDolphins.AsNoTracking()
            .FirstOrDefaultAsync(d => d.StudentId == studentId, cancellationToken);
        var deals = PondCatalog.DailyDeals(today);

        if (dolphin is null)
        {
            var pending = await context.DolphinLoginDays.AsNoTracking()
                .Where(d => d.StudentId == studentId && !d.Paid).SumAsync(d => d.Coins, cancellationToken);
            var total = await context.StudentDolphins.CountAsync(cancellationToken);
            var catalog = PondCatalog.Items
                .Select(i => ToItem(i, PondCatalog.FreeItems.Contains(i.Key) ? 1 : 0, deals, null, PondCatalog.StartWeightGrams))
                .ToList();
            return new PondStateDto(null, PondCatalog.Species, catalog, [], null, total, [],
                PondCatalog.DecorSlots("baby"), null, PondCatalog.SpeciesProfiles, pending);
        }

        // This entity is untracked. Settle a view of its mass for accurate food previews.
        Settle(dolphin, today);
        var owned = await context.DolphinInventoryItems.AsNoTracking()
            .Where(i => i.DolphinId == dolphin.Id)
            .Select(i => new { i.ItemKey, i.Quantity })
            .ToListAsync(cancellationToken);
        var inventory = owned.ToDictionary(i => i.ItemKey, i => i.Quantity);

        var recent = await context.DolphinCoinEntries.AsNoTracking()
            .Where(e => e.DolphinId == dolphin.Id)
            .OrderByDescending(e => e.CreatedAt).ThenByDescending(e => e.Id)
            .Take(20)
            .ToListAsync(cancellationToken);

        var claimed = await context.DolphinCoinEntries.AsNoTracking()
            .Where(e => e.DolphinId == dolphin.Id &&
                        (e.SourceKey.StartsWith("set:") || e.SourceKey.StartsWith("milestone:")))
            .Select(e => e.SourceKey)
            .ToListAsync(cancellationToken);

        var rank = await RankAsync(context, dolphin, cancellationToken);
        var pondCount = await context.StudentDolphins.CountAsync(cancellationToken);
        var weight = CurrentWeight(dolphin, today);

        return new PondStateDto(
            ToDolphin(dolphin, today),
            PondCatalog.Species,
            PondCatalog.Items.Select(i => ToItem(i, PondCatalog.FreeItems.Contains(i.Key) ? 1 : inventory.GetValueOrDefault(i.Key), deals, dolphin, weight)).ToList(),
            recent.Select(Entry).ToList(),
            rank,
            pondCount,
            claimed,
            PondCatalog.DecorSlots(PondCatalog.Stage(dolphin)), PondCatalog.NextUpgrade(dolphin), PondCatalog.SpeciesProfiles);
    }

    public static DolphinDto ToDolphin(StudentDolphin d, DateOnly today)
    {
        var weight = CurrentWeight(d, today);
        var stored = PondCatalog.SettledMass(d, today).Stored;
        var total = weight + stored;
        return new DolphinDto(
            d.Id, d.Name, d.Species, weight, PondCatalog.Stage(d), d.CoinBalance,
            d.CoinsEarnedTotal, d.CheckInStreak, d.LastCheckInDate == today, d.CreatedAt, Equipment(d),
            PondCatalog.IsHungry(d.LastFedOn, today), PondCatalog.DailyBurnGrams(total, d.LastFedOn == today),
            PondCatalog.FoodEfficiencyPercent(total), PondCatalog.Level(d), 100, d.UpgradeAttempts,
            stored, d.FeedingCycle, d.DietHistory, d.UpdatedAt);
    }

    private static PondItemDto ToItem(PondItem item, int quantity, IReadOnlySet<string> deals, StudentDolphin? dolphin, int weightGrams)
    {
        var isFood = item.Category == PondItemCategory.Food;
        return new PondItemDto(
            item.Key,
            item.Category.ToString().ToLowerInvariant(),
            PondCatalog.PriceOn(item, deals),
            item.Rarity,
            isFood ? Math.Min(PondCatalog.FoodGrowth(item.GrowthGrams, weightGrams + (dolphin?.StoredNutritionGrams ?? 0)),
                dolphin is null ? int.MaxValue : PondCatalog.AvailableGrowth(dolphin, PondCatalog.NutritionWeight(dolphin))) : 0,
            !isFood && item.Category != PondItemCategory.Material && quantity > 0,
            item.Price,
            deals.Contains(item.Key),
            item.RequiredStage,
            dolphin is not null && !PondCatalog.CanUse(item, dolphin), quantity, item.RequiredSpecies);
    }
}
