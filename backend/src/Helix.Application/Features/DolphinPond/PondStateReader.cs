using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.DolphinPond.DTOs;
using Helix.Application.Features.LearningCompanion;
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

    private sealed class CoinEntryRow
    {
        public bool Recent { get; init; }
        public string SourceKey { get; init; } = "";
        public string SourceType { get; init; } = "";
        public int Amount { get; init; }
        public string? Detail { get; init; }
        public DateTimeOffset CreatedAt { get; init; }
    }

    private sealed class ScoredDolphin
    {
        public StudentDolphin Dolphin { get; init; } = null!;
        public double Score { get; init; }
    }

    private static IQueryable<ScoredDolphin> Scores(IQueryable<StudentDolphin> dolphins, DateOnly today)
    {
        var dayOffset = today.DayNumber * -Math.Log(1 - PondCatalog.AbsentDayPercent / 100d);
        return dolphins.Select(d => new ScoredDolphin
        {
            Dolphin = d,
            // The stored key predicts later days. Today's still-unspent upkeep must not
            // affect today's ordering, particularly between fed and unfed dolphins.
            Score = d.WeightUpdatedOn >= today
                ? ((long)d.WeightGrams + d.StoredNutritionGrams <= PondCatalog.StartWeightGrams ? 0
                    : Math.Log((double)((long)d.WeightGrams + d.StoredNutritionGrams - PondCatalog.StartWeightGrams)) + dayOffset)
                : d.RankScore,
        });
    }

    /// <summary>Today's combined mass first, then earned coins and the oldest dolphin.</summary>
    public static IQueryable<StudentDolphin> Ranked(IQueryable<StudentDolphin> dolphins, DateOnly today) =>
        Scores(dolphins, today).OrderByDescending(row => row.Score)
            .ThenByDescending(row => row.Dolphin.CoinsEarnedTotal)
            .ThenBy(row => row.Dolphin.Id).Select(row => row.Dolphin);

    /// <summary>1-based place, computed in SQL without loading the school's dolphins.</summary>
    public static async Task<int> RankAsync(
        IApplicationDbContext context, StudentDolphin dolphin, DateOnly today, CancellationToken cancellationToken) =>
        (await RankAndCountAsync(context, dolphin, today, cancellationToken)).Rank;

    /// <summary>The 1-based place and the number of dolphins in the pond.</summary>
    public static async Task<(int Rank, int PondCount)> RankAndCountAsync(
        IApplicationDbContext context, StudentDolphin dolphin, DateOnly today, CancellationToken cancellationToken)
    {
        var rows = Scores(context.StudentDolphins.AsNoTracking(), today);
        // Use the database's own floating-point result for both sides of comparisons.
        var score = await rows.Where(row => row.Dolphin.Id == dolphin.Id).Select(row => row.Score).FirstAsync(cancellationToken);
        var coins = dolphin.CoinsEarnedTotal;
        var id = dolphin.Id;
        var grams = PondCatalog.SettledMass(dolphin, today).Weight;
        var gain = grams - PondCatalog.StartWeightGrams;
        if (gain <= 0)
        {
            // The places ahead and the pond size in one round trip.
            var tally = await rows.GroupBy(_ => 1).Select(g => new
            {
                Total = g.Count(),
                Ahead = g.Count(row => row.Dolphin.Id != id &&
                    (row.Score > score || (row.Score == score &&
                        (row.Dolphin.CoinsEarnedTotal > coins || (row.Dolphin.CoinsEarnedTotal == coins && row.Dolphin.Id < id)))))
            }).SingleAsync(cancellationToken); // one group; First without OrderBy or filter makes EF warn
            return (1 + tally.Ahead, tally.Total);
        }

        // Scores closer than about one gram are ties on the displayed weight: compare those
        // by rounded grams, then coins earned, then the oldest dolphin, exactly like the list.
        var band = 1.0 / gain;
        var upper = score + band;
        var aboveTally = await rows.GroupBy(_ => 1).Select(g => new
        {
            Total = g.Count(),
            Above = g.Count(row => row.Dolphin.Id != id && row.Score > upper)
        }).SingleAsync(cancellationToken);
        var above = aboveTally.Above;
        var near = await rows.Where(row => row.Dolphin.Id != id && row.Score >= score - band && row.Score <= score + band)
            .Select(row => new { row.Dolphin.Id, row.Dolphin.WeightGrams, row.Dolphin.StoredNutritionGrams,
                row.Dolphin.WeightUpdatedOn, row.Dolphin.LastFedOn, row.Dolphin.CoinsEarnedTotal })
            .ToListAsync(cancellationToken);
        var nearAhead = near.Count(r =>
        {
            var theirs = PondCatalog.SettledMass(new StudentDolphin { WeightGrams = r.WeightGrams,
                StoredNutritionGrams = r.StoredNutritionGrams, WeightUpdatedOn = r.WeightUpdatedOn, LastFedOn = r.LastFedOn }, today).Weight;
            return theirs > grams || (theirs == grams &&
                (r.CoinsEarnedTotal > coins || (r.CoinsEarnedTotal == coins && r.Id < id)));
        });
        return (1 + above + nearAhead, aboveTally.Total);
    }

    /// <summary>
    /// The top of the leaderboard with each dolphin's mass settled to today. A few extra rows
    /// are read so dolphins tied on rounded weight are ordered by coins and age, not by tiny
    /// floating-point differences.
    /// </summary>
    public static async Task<List<PondStanding>> TopStandingsAsync(
        IApplicationDbContext context, DateOnly today, int take, CancellationToken cancellationToken)
    {
        var rows = await Ranked(context.StudentDolphins.AsNoTracking(), today)
            .Take(take + 10)
            .Select(d => new { d.Id, d.StudentId, d.WeightGrams, d.StoredNutritionGrams, d.WeightUpdatedOn, d.LastFedOn, d.CoinsEarnedTotal })
            .ToListAsync(cancellationToken);
        return rows
            .Select(r =>
            {
                var mass = PondCatalog.SettledMass(new StudentDolphin { WeightGrams = r.WeightGrams,
                    StoredNutritionGrams = r.StoredNutritionGrams, WeightUpdatedOn = r.WeightUpdatedOn, LastFedOn = r.LastFedOn }, today);
                return new PondStanding(r.Id, r.StudentId, mass.Weight, r.CoinsEarnedTotal, mass.Stored);
            })
            .OrderByDescending(s => (long)s.WeightGrams + s.StoredNutritionGrams)
            .ThenByDescending(s => s.CoinsEarnedTotal)
            .ThenBy(s => s.DolphinId)
            .Take(take)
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
            if (context.VocabTestAttempts is not null && context.VocabStudySessions is not null)
                pending += await Helix.Application.Features.Vocabulary.VocabRewards.PendingAsync(context, studentId, cancellationToken);
            pending += await ArcadeRewards.PendingAsync(context, studentId, cancellationToken);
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

        // The 20 latest entries and every claimed set/milestone key, read together in one round trip.
        var dolphinId = dolphin.Id;
        var entryRows = await context.DolphinCoinEntries.AsNoTracking()
            .Where(e => e.DolphinId == dolphinId)
            .OrderByDescending(e => e.CreatedAt).ThenByDescending(e => e.Id)
            .Take(20)
            .Select(e => new CoinEntryRow { Recent = true, SourceKey = e.SourceKey, SourceType = e.SourceType, Amount = e.Amount, Detail = e.Detail, CreatedAt = e.CreatedAt })
            .Concat(context.DolphinCoinEntries.AsNoTracking()
                .Where(e => e.DolphinId == dolphinId &&
                            (e.SourceKey.StartsWith("set:") || e.SourceKey.StartsWith("milestone:")))
                .Select(e => new CoinEntryRow { Recent = false, SourceKey = e.SourceKey, SourceType = e.SourceType, Amount = e.Amount, Detail = e.Detail, CreatedAt = e.CreatedAt }))
            .ToListAsync(cancellationToken);
        var recent = entryRows.Where(r => r.Recent)
            .Select(r => new PondCoinEntryDto(r.SourceType, r.Amount, r.Detail, r.CreatedAt)).ToList();
        var claimed = entryRows.Where(r => !r.Recent).Select(r => r.SourceKey).ToList();

        var (rank, pondCount) = await RankAndCountAsync(context, dolphin, today, cancellationToken);
        var weight = CurrentWeight(dolphin, today);
        var studyDays = await StudyStreakReader.DaysAsync(context, studentId, today, cancellationToken);

        return new PondStateDto(
            ToDolphin(dolphin, today, studyDays),
            PondCatalog.Species,
            PondCatalog.Items.Select(i => ToItem(i, PondCatalog.FreeItems.Contains(i.Key) ? 1 : inventory.GetValueOrDefault(i.Key), deals, dolphin, weight)).ToList(),
            recent,
            rank,
            pondCount,
            claimed,
            PondCatalog.DecorSlots(PondCatalog.Stage(dolphin)), PondCatalog.NextUpgrade(dolphin), PondCatalog.SpeciesProfiles);
    }

    /// <param name="studyDays">The student's study days (<see cref="StudyStreakReader"/>): the streak shown is the study streak the
    /// whole app shows, and "checked in today" means today is a study day.</param>
    public static DolphinDto ToDolphin(StudentDolphin d, DateOnly today, IReadOnlySet<DateOnly> studyDays)
    {
        var weight = CurrentWeight(d, today);
        var stored = PondCatalog.SettledMass(d, today).Stored;
        var total = weight + stored;
        var fedToday = d.LastFedOn == today;
        return new DolphinDto(
            d.Id, d.Name, d.Species, weight, PondCatalog.Stage(d), d.CoinBalance,
            d.CoinsEarnedTotal, ActivityDayCalculator.CurrentStreak(studyDays, today), studyDays.Contains(today), d.CreatedAt, Equipment(d),
            PondCatalog.IsHungry(d.LastFedOn, today), PondCatalog.DailyBurnGrams(total, fedToday),
            PondCatalog.FoodEfficiencyPercent(total), PondCatalog.Level(d), 100, d.UpgradeAttempts,
            stored, d.FeedingCycle, d.DietHistory, d.UpdatedAt, fedToday);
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
