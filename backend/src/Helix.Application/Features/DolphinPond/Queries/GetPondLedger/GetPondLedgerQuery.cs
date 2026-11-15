using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.DolphinPond.DTOs;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.DolphinPond.Queries.GetPondLedger;

/// <summary>One page of the student's coin history, newest first.</summary>
public sealed record GetPondLedgerQuery(int Page = 1, int PageSize = 8) : IRequest<PondLedgerDto>;

public sealed class GetPondLedgerQueryHandler(IApplicationDbContext context, ICurrentUserService user)
    : IRequestHandler<GetPondLedgerQuery, PondLedgerDto>
{
    public async Task<PondLedgerDto> Handle(GetPondLedgerQuery request, CancellationToken cancellationToken)
    {
        var studentId = PondStateReader.RequireStudentId(user);
        var pageSize = Math.Clamp(request.PageSize, 5, 50);
        var dolphinId = await context.StudentDolphins.AsNoTracking()
            .Where(d => d.StudentId == studentId)
            .Select(d => (long?)d.Id)
            .FirstOrDefaultAsync(cancellationToken);
        if (dolphinId is null)
            return new PondLedgerDto([], 1, pageSize, 0);

        var entries = context.DolphinCoinEntries.AsNoTracking().Where(e => e.DolphinId == dolphinId);
        var total = await entries.CountAsync(cancellationToken);
        var pages = Math.Max(1, (total + pageSize - 1) / pageSize);
        var page = Math.Clamp(request.Page, 1, pages);
        var items = await entries
            .OrderByDescending(e => e.CreatedAt).ThenByDescending(e => e.Id)
            .Skip((page - 1) * pageSize)
            .Take(pageSize)
            .ToListAsync(cancellationToken);

        return new PondLedgerDto(items.Select(PondStateReader.Entry).ToList(), page, pageSize, total);
    }
}
