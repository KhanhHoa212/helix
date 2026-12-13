using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.LearningCompanion;
using Helix.Domain.Entities;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.DolphinPond.Commands.CheckInPond;

public sealed record CheckInPondCommand : IRequest<PondLoginResult>;
/// <param name="NewLoginCoins">Coins of the study days recorded by this call (today's, and any the page had not seen yet).</param>
/// <param name="Streak">The current study streak, the one the whole app shows; <paramref name="StreakDay"/> is its day in the 7-day week.</param>
/// <param name="ChestSkin">A-rank skin the weekly chest just gave, if any.</param>
/// <param name="ChestCoins">Coins the weekly chest gave instead of a skin.</param>
/// <param name="StudiedToday">Whether today is a study day yet; until it is, the page keeps asking.</param>
public sealed record PondLoginResult(int NewLoginCoins, int CreditedCoins, int PendingCoins, int? CoinBalance,
    int Streak = 0, int StreakDay = 0, string? ChestSkin = null, int ChestCoins = 0, bool StudiedToday = false);

/// <summary>
/// Pays the pond's daily reward for study days (<see cref="PondLoginRewards"/>). The page calls it about once a minute until the student
/// has studied today, so the usual answer, "nothing new", is read without taking the pond lock: the study days, the recent and unpaid
/// recorded days, and the coin balance. Only a study day to record or coins to pay take the lock, and are checked again under it.
/// </summary>
public sealed class CheckInPondCommandHandler(IApplicationDbContext context, ICurrentUserService currentUser, IDateTimeService clock)
    : IRequestHandler<CheckInPondCommand, PondLoginResult>
{
    public async Task<PondLoginResult> Handle(CheckInPondCommand request, CancellationToken cancellationToken)
    {
        var studentId = PondStateReader.RequireStudentId(currentUser);
        var now = new DateTimeOffset(clock.UtcNow, TimeSpan.Zero);
        var today = ActivityDayCalculator.DayOf(now);

        IReadOnlySet<DateOnly> days = await StudyStreakReader.DaysAsync(context, studentId, now, cancellationToken);
        var windowStart = today.AddDays(-(PondLoginRewards.BackfillDays - 1));
        var recorded = await context.DolphinLoginDays.AsNoTracking()
            .Where(d => d.StudentId == studentId && (d.Date >= windowStart || !d.Paid))
            .Select(d => new { d.Date, d.Paid, d.Coins })
            .ToListAsync(cancellationToken);
        var firstOpen = PondLoginRewards.FirstOpenDay(today, recorded.Count == 0 ? null : recorded.Max(d => d.Date));
        var toRecord = days.Any(d => d >= firstOpen && d <= today);
        var balance = await context.StudentDolphins.AsNoTracking()
            .Where(d => d.StudentId == studentId).Select(d => (int?)d.CoinBalance).FirstOrDefaultAsync(cancellationToken);
        var toPay = balance is not null && recorded.Any(d => !d.Paid);
        if (!toRecord && !toPay)
            return Result(0, [], recorded.Where(d => !d.Paid).Sum(d => d.Coins), balance, days, today);

        var newCoins = 0;
        StudentDolphin? dolphin = null;
        var added = new List<DolphinCoinEntry>();
        await context.ExecuteDolphinPondAsync(studentId, async token =>
        {
            var record = await PondLoginRewards.RecordAsync(context, studentId, now, token);
            newCoins = record.NewCoins;
            days = record.StudyDays;
            dolphin = await context.StudentDolphins.FirstOrDefaultAsync(d => d.StudentId == studentId, token);
            if (dolphin is not null)
            {
                PondStateReader.Settle(dolphin, today);
                await PondLoginRewards.PayAsync(context, dolphin, added, token);
            }
            await context.SaveChangesAsync(token);
        }, cancellationToken);
        var pending = await context.DolphinLoginDays.AsNoTracking()
            .Where(d => d.StudentId == studentId && !d.Paid).SumAsync(d => d.Coins, cancellationToken);
        return Result(newCoins, added, pending, dolphin?.CoinBalance, days, today);
    }

    private static PondLoginResult Result(int newCoins, List<DolphinCoinEntry> added, int pending, int? balance,
        IReadOnlySet<DateOnly> days, DateOnly today)
    {
        var streak = ActivityDayCalculator.CurrentStreak(days, today);
        var chest = added.FirstOrDefault(e => e.SourceType == PondLoginRewards.ChestSource);
        return new(newCoins, added.Where(e => e.SourceType != PondLoginRewards.ChestSource).Sum(e => e.Amount), pending,
            balance, streak, streak == 0 ? 0 : PondCatalog.StreakWeekDay(streak),
            chest is { Detail: not "coins" } ? chest.Detail : null, chest?.Amount ?? 0, days.Contains(today));
    }
}
