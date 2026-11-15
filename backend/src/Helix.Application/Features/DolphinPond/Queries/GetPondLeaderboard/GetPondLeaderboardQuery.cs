using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.DolphinPond.DTOs;
using Helix.Domain.Entities;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.DolphinPond.Queries.GetPondLeaderboard;

/// <summary>Body weight plus stored nutrition determines standing. Coins earned break ties.</summary>
public sealed record GetPondLeaderboardQuery(int Take = 20) : IRequest<PondLeaderboardDto>;

public sealed class GetPondLeaderboardQueryHandler : IRequestHandler<GetPondLeaderboardQuery, PondLeaderboardDto>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;
    private readonly IDateTimeService _clock;

    public GetPondLeaderboardQueryHandler(IApplicationDbContext context, ICurrentUserService currentUser, IDateTimeService clock)
    {
        _context = context;
        _currentUser = currentUser;
        _clock = clock;
    }

    public async Task<PondLeaderboardDto> Handle(GetPondLeaderboardQuery request, CancellationToken cancellationToken)
    {
        var studentId = PondStateReader.RequireStudentId(_currentUser);
        var take = Math.Clamp(request.Take, 1, 50);
        var today = PondCatalog.VietnamDate(_clock.UtcNow);

        var top = await PondStateReader.TopStandingsAsync(_context, today, take, cancellationToken);
        var total = await _context.StudentDolphins.CountAsync(cancellationToken);
        var mine = await _context.StudentDolphins.AsNoTracking()
            .FirstOrDefaultAsync(d => d.StudentId == studentId, cancellationToken);

        var shownIds = top.Select(s => s.DolphinId).ToList();
        if (mine is not null && !shownIds.Contains(mine.Id)) shownIds.Add(mine.Id);
        var rows = await _context.StudentDolphins.AsNoTracking()
            .Where(d => shownIds.Contains(d.Id))
            .Select(d => new { Dolphin = d, d.Student.FullName })
            .ToListAsync(cancellationToken);
        var byId = rows.ToDictionary(r => r.Dolphin.Id);

        var entries = top.Select((s, index) => ToEntry(index + 1, s.StudentId == studentId,
            byId[s.DolphinId].FullName, byId[s.DolphinId].Dolphin, s.WeightGrams, s.StoredNutritionGrams)).ToList();

        var me = entries.FirstOrDefault(e => e.IsMe);
        if (me is null && mine is not null)
        {
            var mass = PondCatalog.SettledMass(mine, today);
            var rank = await PondStateReader.RankAsync(_context, mine, today, cancellationToken);
            me = ToEntry(rank, true, byId[mine.Id].FullName, mine, mass.Weight, mass.Stored);
        }
        return new PondLeaderboardDto(entries, me, total);
    }

    private static PondLeaderboardEntryDto ToEntry(int rank, bool isMe, string fullName, StudentDolphin d, int weight, int stored) =>
        new(rank, isMe, PondCatalog.ShortName(fullName), d.Name, d.Species, weight,
            PondCatalog.Stage(d), d.CoinsEarnedTotal, PondStateReader.Equipment(d), stored);
}
