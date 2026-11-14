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

        var standings = await PondStateReader.StandingsAsync(_context, today, cancellationToken);
        var shownIds = standings.Take(take).Select(s => s.DolphinId).ToList();
        var mine = standings.FindIndex(s => s.StudentId == studentId);
        if (mine >= take) shownIds.Add(standings[mine].DolphinId);

        var rows = await _context.StudentDolphins.AsNoTracking()
            .Where(d => shownIds.Contains(d.Id))
            .Select(d => new { Dolphin = d, d.Student.FullName })
            .ToListAsync(cancellationToken);
        var byId = rows.ToDictionary(r => r.Dolphin.Id);

        PondLeaderboardEntryDto Entry(int index) =>
            ToEntry(index + 1, standings[index].StudentId == studentId, byId[standings[index].DolphinId].FullName,
                byId[standings[index].DolphinId].Dolphin, standings[index].WeightGrams, standings[index].StoredNutritionGrams);

        var top = Enumerable.Range(0, Math.Min(take, standings.Count)).Select(Entry).ToList();
        var me = mine >= 0 ? Entry(mine) : null;
        return new PondLeaderboardDto(top, me, standings.Count);
    }

    private static PondLeaderboardEntryDto ToEntry(int rank, bool isMe, string fullName, StudentDolphin d, int weight, int stored) =>
        new(rank, isMe, PondCatalog.ShortName(fullName), d.Name, d.Species, weight,
            PondCatalog.Stage(d), d.CoinsEarnedTotal, PondStateReader.Equipment(d), stored);
}
