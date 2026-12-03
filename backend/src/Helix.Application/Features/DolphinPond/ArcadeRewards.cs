using Helix.Application.Contracts.Persistence;
using Helix.Domain.Entities;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.DolphinPond;

/// <summary>
/// Turns unpaid dictation/arcade attempts into pond coins. Attempts played before
/// adopting a dolphin are preserved and credited once when the student claims or adopts,
/// respecting the daily per-deck cap. Call only inside the student's pond lock.
/// </summary>
internal static class ArcadeRewards
{
    public const string SourceType = "ArcadeGame";

    public static int ComputeCoinReward(int correctCount, int accuracyPercent, string playStyle)
    {
        if (correctCount <= 0) return 0;
        var baseCoins = accuracyPercent == 100 ? 40
            : accuracyPercent >= 80 ? 25
            : accuracyPercent >= 50 ? 15
            : Math.Min(12, Math.Max(5, correctCount * 2));
        return playStyle == "Chill"
            ? (int)Math.Round(baseCoins * 0.75, MidpointRounding.AwayFromZero)
            : baseCoins;
    }

    public static async Task<int> PayAsync(
        IApplicationDbContext context,
        StudentDolphin dolphin,
        List<DolphinCoinEntry> added,
        CancellationToken token)
    {
        if (context.DictationGameAttempts is null || context.DolphinCoinEntries is null)
            return 0;

        var attempts = await context.DictationGameAttempts.AsNoTracking()
            .Where(a => a.StudentId == dolphin.StudentId && a.CorrectItems > 0)
            .OrderBy(a => a.CompletedAt)
            .ThenBy(a => a.Id)
            .ToListAsync(token);

        if (attempts.Count == 0)
            return 0;

        var paidByAttemptKey = (await context.DolphinCoinEntries.AsNoTracking()
                .Where(e => e.DolphinId == dolphin.Id &&
                            (e.SourceType == SourceType || e.SourceKey.StartsWith("arcade:attempt:")))
                .Select(e => new { e.SourceKey, e.Amount })
                .ToListAsync(token))
            .GroupBy(e => e.SourceKey, StringComparer.Ordinal)
            .ToDictionary(g => g.Key, g => g.Sum(x => x.Amount), StringComparer.Ordinal);

        var credited = 0;
        foreach (var dayGroup in attempts.GroupBy(a => (a.DeckId, Day: PondCatalog.VietnamDate(a.CompletedAt.UtcDateTime))))
        {
            var ranked = dayGroup
                .Select(a => new { Attempt = a, Coins = ComputeCoinReward(a.CorrectItems, a.AccuracyPercent, a.PlayStyle) })
                .OrderByDescending(x => x.Coins)
                .ThenBy(x => x.Attempt.CompletedAt)
                .ThenBy(x => x.Attempt.Id)
                .ToList();

            var best = ranked[0];
            if (best.Coins <= 0) continue;

            var alreadyPaid = dayGroup.Sum(a =>
                paidByAttemptKey.TryGetValue(AttemptKey(a.Id), out var amt) ? amt : 0);
            var delta = Math.Max(0, best.Coins - alreadyPaid);
            if (delta <= 0) continue;

            var key = AttemptKey(best.Attempt.Id);
            if (paidByAttemptKey.ContainsKey(key)) continue;

            var entry = new DolphinCoinEntry
            {
                DolphinId = dolphin.Id,
                SourceKey = key,
                SourceType = SourceType,
                Amount = delta,
                Detail = $"{best.Attempt.GameMode}: {best.Attempt.AccuracyPercent}% accuracy",
            };
            context.DolphinCoinEntries.Add(entry);
            added.Add(entry);
            paidByAttemptKey[key] = delta;
            dolphin.CoinBalance = checked(dolphin.CoinBalance + delta);
            dolphin.CoinsEarnedTotal = checked(dolphin.CoinsEarnedTotal + delta);
            credited += delta;
        }

        return credited;
    }

    /// <summary>Coins earned in arcade games while the student does not yet have a dolphin.</summary>
    public static async Task<int> PendingAsync(IApplicationDbContext context, long studentId, CancellationToken token)
    {
        if (context.DictationGameAttempts is null)
            return 0;

        var attempts = await context.DictationGameAttempts.AsNoTracking()
            .Where(a => a.StudentId == studentId && a.CorrectItems > 0)
            .Select(a => new { a.DeckId, a.CompletedAt, a.CorrectItems, a.AccuracyPercent, a.PlayStyle })
            .ToListAsync(token);

        return attempts
            .GroupBy(a => (a.DeckId, Day: PondCatalog.VietnamDate(a.CompletedAt.UtcDateTime)))
            .Sum(g => g.Max(a => ComputeCoinReward(a.CorrectItems, a.AccuracyPercent, a.PlayStyle)));
    }

    public static string AttemptKey(long attemptId) =>
        attemptId > 0
            ? FormattableString.Invariant($"arcade:attempt:{attemptId}")
            : FormattableString.Invariant($"arcade:attempt:{Guid.NewGuid():N}");
}
