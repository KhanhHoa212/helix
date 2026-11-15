using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Domain.Entities;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.DolphinPond.Commands.CheckInPond;

public sealed record CheckInPondCommand : IRequest<PondLoginResult>;
/// <param name="Streak">Current login streak; <paramref name="StreakDay"/> is its day in the 7-day week.</param>
/// <param name="ChestSkin">A-rank skin the weekly chest just gave, if any.</param>
/// <param name="ChestCoins">Coins the weekly chest gave instead of a skin.</param>
public sealed record PondLoginResult(int NewLoginCoins, int CreditedCoins, int PendingCoins, int? CoinBalance,
    int Streak = 0, int StreakDay = 0, string? ChestSkin = null, int ChestCoins = 0);

public sealed class CheckInPondCommandHandler(IApplicationDbContext context, ICurrentUserService currentUser, IDateTimeService clock)
    : IRequestHandler<CheckInPondCommand, PondLoginResult>
{
    public async Task<PondLoginResult> Handle(CheckInPondCommand request, CancellationToken cancellationToken)
    {
        var studentId = PondStateReader.RequireStudentId(currentUser);
        var today = PondCatalog.VietnamDate(clock.UtcNow);
        var newCoins = 0;
        StudentDolphin? dolphin = null;
        var added = new List<DolphinCoinEntry>();
        await context.ExecuteDolphinPondAsync(studentId, async token =>
        {
            newCoins = await PondLoginRewards.RecordAsync(context, studentId, today, token);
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
        var streak = await context.DolphinLoginDays.AsNoTracking()
            .Where(d => d.StudentId == studentId).OrderByDescending(d => d.Date)
            .Select(d => d.Streak).FirstOrDefaultAsync(cancellationToken);
        var chest = added.FirstOrDefault(e => e.SourceType == PondLoginRewards.ChestSource);
        return new(newCoins, added.Where(e => e.SourceType != PondLoginRewards.ChestSource).Sum(e => e.Amount), pending,
            dolphin?.CoinBalance, streak, streak == 0 ? 0 : PondCatalog.StreakWeekDay(streak),
            chest is { Detail: not "coins" } ? chest.Detail : null, chest?.Amount ?? 0);
    }
}
