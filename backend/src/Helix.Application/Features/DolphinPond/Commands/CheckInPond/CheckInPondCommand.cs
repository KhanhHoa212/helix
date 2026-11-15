using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Domain.Entities;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.DolphinPond.Commands.CheckInPond;

public sealed record CheckInPondCommand : IRequest<PondLoginResult>;
public sealed record PondLoginResult(int NewLoginCoins, int CreditedCoins, int PendingCoins, int? CoinBalance);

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
            if (dolphin is not null) await PondLoginRewards.PayAsync(context, dolphin, added, token);
            await context.SaveChangesAsync(token);
        }, cancellationToken);
        var pending = await context.DolphinLoginDays.AsNoTracking()
            .Where(d => d.StudentId == studentId && !d.Paid).SumAsync(d => d.Coins, cancellationToken);
        return new(newCoins, added.Sum(e => e.Amount), pending, dolphin?.CoinBalance);
    }
}
