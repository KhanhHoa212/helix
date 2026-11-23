using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.DolphinPond;
using Helix.Domain.Entities;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Vocabulary;

/// <summary>
/// Turns earned vocabulary coins into pond coins. Coins are banked on the attempt or study
/// session first, so a student without a dolphin keeps them until adoption.
/// Call only inside the student's pond lock.
/// </summary>
internal static class VocabRewards
{
    public const string TestSource = "vocab-test";
    public const string StudySource = "vocab-study";

    public static async Task<int> PayAsync(IApplicationDbContext context, StudentDolphin dolphin,
        List<DolphinCoinEntry> added, CancellationToken token)
    {
        var credited = 0;
        var attempts = await context.VocabTestAttempts
            .Where(a => a.StudentId == dolphin.StudentId && a.Finished && !a.Paid && a.Coins > 0)
            .OrderBy(a => a.FinishedAt).ToListAsync(token);
        foreach (var attempt in attempts)
        {
            credited += Credit(context, dolphin, added, FormattableString.Invariant($"{TestSource}:{attempt.Id:N}"),
                TestSource, attempt.Coins, FormattableString.Invariant($"{attempt.ListNo}.{attempt.LessonNo}"));
            attempt.Paid = true;
        }

        var sessions = await context.VocabStudySessions
            .Where(s => s.StudentId == dolphin.StudentId && s.PaidMinutes < s.RewardedMinutes)
            .OrderBy(s => s.StartedAt).ToListAsync(token);
        foreach (var session in sessions)
        {
            var minutes = session.RewardedMinutes - session.PaidMinutes;
            credited += Credit(context, dolphin, added,
                FormattableString.Invariant($"{StudySource}:{session.Id:N}:{session.RewardedMinutes}"),
                StudySource, checked(minutes * VocabRules.StudyCoinsPerMinute),
                FormattableString.Invariant($"{session.ListNo}.{session.LessonNo}"));
            session.PaidMinutes = session.RewardedMinutes;
        }
        return credited;
    }

    /// <summary>Coins earned in the vocabulary game that are still waiting for a dolphin.</summary>
    public static async Task<int> PendingAsync(IApplicationDbContext context, long studentId, CancellationToken token)
    {
        var tests = await context.VocabTestAttempts.AsNoTracking()
            .Where(a => a.StudentId == studentId && a.Finished && !a.Paid)
            .SumAsync(a => a.Coins, token);
        var minutes = await context.VocabStudySessions.AsNoTracking()
            .Where(s => s.StudentId == studentId && s.PaidMinutes < s.RewardedMinutes)
            .SumAsync(s => s.RewardedMinutes - s.PaidMinutes, token);
        return tests + minutes * VocabRules.StudyCoinsPerMinute;
    }

    private static int Credit(IApplicationDbContext context, StudentDolphin dolphin, List<DolphinCoinEntry> added,
        string key, string type, int amount, string detail)
    {
        if (amount <= 0) return 0;
        var entry = new DolphinCoinEntry
        {
            DolphinId = dolphin.Id, SourceKey = key, SourceType = type, Amount = amount, Detail = detail,
        };
        context.DolphinCoinEntries.Add(entry);
        added.Add(entry);
        dolphin.CoinBalance = checked(dolphin.CoinBalance + amount);
        dolphin.CoinsEarnedTotal = checked(dolphin.CoinsEarnedTotal + amount);
        return amount;
    }
}

/// <summary>Reads shared by the vocabulary commands and queries.</summary>
internal static class VocabState
{
    public static DateOnly Today(DateTime utcNow) => PondCatalog.VietnamDate(utcNow);

    /// <summary>A lesson finished with a perfect score is closed until the next Vietnam day.</summary>
    public static Task<bool> DoneTodayAsync(IApplicationDbContext context, long studentId, int list, int lesson,
        DateOnly today, CancellationToken token) =>
        context.VocabTestAttempts.AsNoTracking().AnyAsync(a => a.StudentId == studentId && a.StudyDate == today &&
            a.ListNo == list && a.LessonNo == lesson && a.Finished && a.Perfect, token);

    /// <summary>Test coins this lesson already paid today. It equals the best score's value because retries only top up.</summary>
    public static Task<int> TestCoinsTodayAsync(IApplicationDbContext context, long studentId, int list, int lesson,
        DateOnly today, CancellationToken token) =>
        context.VocabTestAttempts.AsNoTracking().Where(a => a.StudentId == studentId && a.StudyDate == today &&
            a.ListNo == list && a.LessonNo == lesson && a.Finished).SumAsync(a => a.Coins, token);

    public static async Task<Dictionary<string, VocabWordProgress>> ProgressAsync(IApplicationDbContext context,
        long studentId, IEnumerable<string>? keys, CancellationToken token)
    {
        var query = context.VocabWordProgress.AsNoTracking().Where(p => p.StudentId == studentId);
        if (keys is not null)
        {
            var wanted = keys.ToArray();
            query = query.Where(p => wanted.Contains(p.WordKey));
        }
        return await query.ToDictionaryAsync(p => p.WordKey, StringComparer.Ordinal, token);
    }

    public static DTOs.VocabWordDto Word(VocabWord word, VocabWordProgress? progress) =>
        new(word.Key, word.List, word.Lesson, word.Word, word.Type, word.Ipa, word.Vi, word.En, word.Examples,
            progress?.CorrectCount ?? 0, progress?.WrongCount ?? 0,
            (progress?.Streak ?? 0) >= VocabRules.RememberedStreak);
}
