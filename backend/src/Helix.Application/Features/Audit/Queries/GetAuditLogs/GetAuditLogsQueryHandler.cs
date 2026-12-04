using Helix.Application.Features.Auth.Common;
using Helix.Application.Common.Responses;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.Audit.DTOs;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Audit.Queries.GetAuditLogs;

public class GetAuditLogsQueryHandler : IRequestHandler<GetAuditLogsQuery, PagedResponse<AuditLogDto>>
{
    private readonly IApplicationDbContext _context;

    public GetAuditLogsQueryHandler(IApplicationDbContext context)
    {
        _context = context;
    }

    public async Task<PagedResponse<AuditLogDto>> Handle(GetAuditLogsQuery request, CancellationToken cancellationToken)
    {
        var query = AuditLogQueryFilters.ApplyScalarFilters(
            _context.AuditLogs.AsNoTracking().AsQueryable(),
            request.ActorUserId,
            request.Action,
            request.EntityType,
            request.From,
            request.To);

        // The admin overview's activity feed: sign-ins have their own chart there and would bury every change.
        if (request.ExcludeSignIns)
        {
            query = query.Where(a => a.Action != AuthAuditLog.LoginSucceeded && a.Action != AuthAuditLog.LoginFailed);
        }

        if (!string.IsNullOrWhiteSpace(request.SearchTerm))
        {
            var matchedIds = await AuditLogQueryFilters.FindMatchingUserIdsAsync(
                _context, request.SearchTerm, cancellationToken);
            query = AuditLogQueryFilters.ApplySearchFilter(query, matchedIds);
        }

        var totalCount = await query.CountAsync(cancellationToken);

        var pageNumber = request.PageNumber > 0 ? request.PageNumber : 1;
        var pageSize = request.PageSize > 0 ? request.PageSize : 20;

        var items = await AuditLogQueryFilters.ToOrderedDtosAsync(
            query,
            _context,
            (pageNumber - 1) * pageSize,
            pageSize,
            cancellationToken);

        return new PagedResponse<AuditLogDto>
        {
            Items = items,
            PageNumber = pageNumber,
            PageSize = pageSize,
            TotalCount = totalCount
        };
    }
}
