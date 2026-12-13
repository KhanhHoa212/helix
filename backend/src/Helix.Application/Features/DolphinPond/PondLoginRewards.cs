using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.LearningCompanion;
using Helix.Domain.Entities;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.DolphinPond;

/// <summary>
/// The pond's daily reward is paid for study days, not for visits: a Vietnam day the student studied (a day the study streak counts,
/// <see cref="StudyStreakReader"/>) gets one <see cref="DolphinLoginDay"/> row with the streak that day reached, and coins by its day in
/// the streak week. A study day the pond has not seen yet (the page was closed before its next check) is still recorded later when it is
/// after the latest recorded day and within the last <see cref="BackfillDays"/> days. Rows written by the old rule (one per web visit)
/// stay as they are, and the table's key never lets a day be paid twice.
/// </summary>
internal static class PondLoginRewards
{
    /// <summary>How far back a study day the pond has not seen yet is still recorded, today included.</summary>
    public const int BackfillDays = 7;

    /// <summary>What <see cref="RecordAsync"/> did: the coins of the days it recorded, and the student's study days it read.</summary>
    public sealed record Recorded(int NewCoins, IReadOnlySet<DateOnly> StudyDays);

    /// <summary>The first day that may still be recorded: the day after the latest recorded one, and never before the back-fill window.</summary>
    public static DateOnly FirstOpenDay(DateOnly today, DateOnly? latestRecorded)
    {
        var first = today.AddDays(-(BackfillDays - 1));
        return latestRecorded is { } latest && latest >= first ? latest.AddDays(1) : first;
    }

    /// <summary>Records the study days not recorded yet. Call only inside the student's pond transaction/lock.</summary>
    public static async Task<Recorded> RecordAsync(IApplicationDbContext context, long studentId,
        DateTimeOffset now, CancellationToken token)
    {
        var today = ActivityDayCalculator.DayOf(now);
        var days = await StudyStreakReader.DaysAsync(context, studentId, now, token);
        var latest = await context.DolphinLoginDays.AsNoTracking()
            .Where(d => d.StudentId == studentId)
            .OrderByDescending(d => d.Date).Select(d => (DateOnly?)d.Date).FirstOrDefaultAsync(token);
        var coins = 0;
        for (var day = FirstOpenDay(today, latest); day <= today; day = day.AddDays(1))
        {
            if (!days.Contains(day)) continue;
            var streak = ActivityDayCalculator.CurrentStreak(days, day);
            var amount = PondCatalog.StudyDayCoins(streak);
            context.DolphinLoginDays.Add(new DolphinLoginDay { StudentId = studentId, Date = day, Streak = streak, Coins = amount });
            coins += amount;
        }
        if (coins > 0) await context.SaveChangesAsync(token);
        return new Recorded(coins, days);
    }

    public const string ChestSource = "checkin-chest";

    /// <summary>
    /// Day 7 of a streak week gives an A-rank skin the dolphin does not own yet, or
    /// coins once it owns them all. Keyed by date so a chest can never open twice.
    /// </summary>
    private static async Task OpenWeeklyChestAsync(IApplicationDbContext context, StudentDolphin dolphin,
        DolphinLoginDay day, List<DolphinCoinEntry> added, CancellationToken token)
    {
        var key = FormattableString.Invariant($"{ChestSource}:{day.Date:yyyy-MM-dd}");
        if (await context.DolphinCoinEntries.AnyAsync(e => e.DolphinId == dolphin.Id && e.SourceKey == key, token)) return;
        var inventory = await context.DolphinInventoryItems.Where(i => i.DolphinId == dolphin.Id).ToListAsync(token);
        var owned = inventory.Where(i => i.Quantity > 0).Select(i => i.ItemKey).ToHashSet(StringComparer.Ordinal);
        var skin = PondCatalog.NextChestSkin(dolphin, owned);
        var amount = 0;
        if (skin is not null)
        {
            var existing = inventory.FirstOrDefault(i => i.ItemKey == skin);
            if (existing is null)
                context.DolphinInventoryItems.Add(new DolphinInventoryItem { DolphinId = dolphin.Id, ItemKey = skin, Quantity = 1 });
            else
                existing.Quantity = 1;
        }
        else
        {
            amount = PondCatalog.WeeklyChestFallbackCoins;
            dolphin.CoinBalance = checked(dolphin.CoinBalance + amount);
            dolphin.CoinsEarnedTotal = checked(dolphin.CoinsEarnedTotal + amount);
        }
        var entry = new DolphinCoinEntry
        {
            DolphinId = dolphin.Id, SourceKey = key, SourceType = ChestSource, Amount = amount,
            Detail = skin ?? "coins",
        };
        context.DolphinCoinEntries.Add(entry);
        added.Add(entry);
    }

    public static async Task PayAsync(IApplicationDbContext context, StudentDolphin dolphin,
        List<DolphinCoinEntry> added, CancellationToken token)
    {
        var days = await context.DolphinLoginDays
            .Where(d => d.StudentId == dolphin.StudentId && !d.Paid)
            .OrderBy(d => d.Date).ToListAsync(token);
        var keys = days.Select(d => FormattableString.Invariant($"checkin:{d.Date:yyyy-MM-dd}")).ToArray();
        var paid = (await context.DolphinCoinEntries.AsNoTracking()
            .Where(e => e.DolphinId == dolphin.Id && keys.Contains(e.SourceKey))
            .Select(e => e.SourceKey).ToListAsync(token)).ToHashSet(StringComparer.Ordinal);
        foreach (var day in days)
        {
            var key = FormattableString.Invariant($"checkin:{day.Date:yyyy-MM-dd}");
            if (paid.Add(key))
            {
                var entry = new DolphinCoinEntry
                {
                    DolphinId = dolphin.Id, SourceKey = key, SourceType = "checkin",
                    Amount = day.Coins, Detail = FormattableString.Invariant($"{day.Streak}"),
                };
                context.DolphinCoinEntries.Add(entry);
                added.Add(entry);
                dolphin.CoinBalance = checked(dolphin.CoinBalance + day.Coins);
                dolphin.CoinsEarnedTotal = checked(dolphin.CoinsEarnedTotal + day.Coins);
            }
            if (PondCatalog.IsChestDay(day.Streak))
                await OpenWeeklyChestAsync(context, dolphin, day, added, token);
            day.Paid = true;
            if (dolphin.LastCheckInDate is null || day.Date > dolphin.LastCheckInDate)
            {
                dolphin.LastCheckInDate = day.Date;
                dolphin.CheckInStreak = day.Streak;
            }
        }
    }
}
