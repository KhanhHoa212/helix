using Helix.Application.Common.Responses;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.Audit.DTOs;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Audit.Queries.GetAuditLogArchives;

public class GetAuditLogArchivesQueryHandler
    : IRequestHandler<GetAuditLogArchivesQuery, PagedResponse<AuditLogArchiveDto>>
{
    private readonly IApplicationDbContext _context;

    public GetAuditLogArchivesQueryHandler(IApplicationDbContext context)
    {
        _context = context;
    }

    public async Task<PagedResponse<AuditLogArchiveDto>> Handle(
        GetAuditLogArchivesQuery request, CancellationToken cancellationToken)
    {
        var query = _context.AuditLogArchives.AsNoTracking();
        var totalCount = await query.CountAsync(cancellationToken);

        var items = await query
            .OrderByDescending(a => a.PeriodStart)
            .ThenByDescending(a => a.Id)
            .Skip((request.PageNumber - 1) * request.PageSize)
            .Take(request.PageSize)
            .Select(a => new AuditLogArchiveDto(
                a.Id, a.Period, a.PeriodStart, a.PeriodEnd, a.Status, a.RowCount, a.ByteSize, a.CompletedAt))
            .ToListAsync(cancellationToken);

        return new PagedResponse<AuditLogArchiveDto>
        {
            Items = items,
            PageNumber = request.PageNumber,
            PageSize = request.PageSize,
            TotalCount = totalCount
        };
    }
}
