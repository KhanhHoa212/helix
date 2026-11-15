using Helix.Application.Contracts.Persistence;
using Helix.Domain.Entities;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.DolphinPond;

/// <summary>Call only inside the student's pond transaction/lock.</summary>
internal static class PondLoginRewards
{
    public static async Task<int> RecordAsync(IApplicationDbContext context, long studentId,
        DateOnly today, CancellationToken token)
    {
        if (await context.DolphinLoginDays.AnyAsync(d => d.StudentId == studentId && d.Date == today, token)) return 0;
        var previous = await context.DolphinLoginDays.AsNoTracking()
            .Where(d => d.StudentId == studentId && d.Date < today)
            .OrderByDescending(d => d.Date).FirstOrDefaultAsync(token);
        // Keep existing students' streaks when moving from pond visits to web logins.
        var dolphin = await context.StudentDolphins.AsNoTracking()
            .FirstOrDefaultAsync(d => d.StudentId == studentId, token);
        var lastDate = previous?.Date ?? dolphin?.LastCheckInDate;
        var streak = previous?.Streak ?? dolphin?.CheckInStreak ?? 0;
        var daily = PondCatalog.CheckIn(today, lastDate, streak);
        if (daily is null) return 0; // A legacy ledger already paid today's visit.
        context.DolphinLoginDays.Add(new DolphinLoginDay
        {
            StudentId = studentId, Date = today, Streak = daily.Value.Streak,
            Coins = daily.Value.Reward.Amount,
        });
        await context.SaveChangesAsync(token);
        return daily.Value.Reward.Amount;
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
            day.Paid = true;
            if (dolphin.LastCheckInDate is null || day.Date > dolphin.LastCheckInDate)
            {
                dolphin.LastCheckInDate = day.Date;
                dolphin.CheckInStreak = day.Streak;
            }
        }
    }
}
