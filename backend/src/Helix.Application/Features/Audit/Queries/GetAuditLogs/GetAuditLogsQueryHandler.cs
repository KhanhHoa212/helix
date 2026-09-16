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
        var query = _context.AuditLogs
            .AsNoTracking()
            .AsQueryable();

        if (request.ActorUserId.HasValue)
        {
            query = query.Where(a => a.ActorUserId == request.ActorUserId.Value);
        }

        if (!string.IsNullOrWhiteSpace(request.Action))
        {
            var action = request.Action.Trim();
            query = query.Where(a => a.Action == action);
        }

        if (!string.IsNullOrWhiteSpace(request.EntityType))
        {
            var entityType = request.EntityType.Trim();
            query = query.Where(a => a.EntityType == entityType);
        }

        if (request.From.HasValue)
        {
            query = query.Where(a => a.CreatedAt >= request.From.Value);
        }

        if (request.To.HasValue)
        {
            query = query.Where(a => a.CreatedAt <= request.To.Value);
        }

        if (!string.IsNullOrWhiteSpace(request.SearchTerm))
        {
            // Match by person name or email on BOTH sides of the record:
            // the actor who performed the action and the user account targeted
            // by it (EntityType "User" stores the target id as text).
            // One bounded lookup first so both predicates stay IN-clauses.
            const int maxMatchedUsers = 1000;
            var search = request.SearchTerm.Trim().ToLower();
            var matchedIds = await _context.Users
                .AsNoTracking()
                .Where(u => u.FullName.ToLower().Contains(search) ||
                            u.Email.ToLower().Contains(search))
                .Select(u => u.Id)
                .Take(maxMatchedUsers)
                .ToListAsync(cancellationToken);

            var matchedIdStrings = matchedIds.Select(id => id.ToString()).ToList();
            query = query.Where(a =>
                (a.ActorUserId.HasValue && matchedIds.Contains(a.ActorUserId.Value)) ||
                (a.EntityType == "User" && a.EntityId != null && matchedIdStrings.Contains(a.EntityId)));
        }

        var totalCount = await query.CountAsync(cancellationToken);

        var pageNumber = request.PageNumber > 0 ? request.PageNumber : 1;
        var pageSize = request.PageSize > 0 ? request.PageSize : 20;

        // Newest first with deterministic tie-breaker. Actor name is left-joined:
        // audit rows survive their actor (SetNull), so the join must tolerate nulls.
        var items = await query
            .OrderByDescending(a => a.CreatedAt)
            .ThenByDescending(a => a.Id)
            .Skip((pageNumber - 1) * pageSize)
            .Take(pageSize)
            .GroupJoin(
                _context.Users.AsNoTracking(),
                log => log.ActorUserId,
                user => (long?)user.Id,
                (log, actors) => new { log, actors })
            .SelectMany(
                x => x.actors.DefaultIfEmpty(),
                (x, actor) => new AuditLogDto(
                    x.log.Id,
                    x.log.Action,
                    x.log.EntityType,
                    x.log.EntityId,
                    null,
                    null,
                    x.log.ActorUserId,
                    actor != null ? actor.FullName : null,
                    actor != null ? actor.Email : null,
                    x.log.Details,
                    x.log.IpAddress,
                    x.log.CreatedAt))
            .ToListAsync(cancellationToken);

        await ResolveTargetNamesAsync(items, cancellationToken);

        return new PagedResponse<AuditLogDto>
        {
            Items = items,
            PageNumber = pageNumber,
            PageSize = pageSize,
            TotalCount = totalCount
        };
    }

    /// <summary>
    /// Fills <c>EntityName</c> so admins see WHO was affected, not just an id.
    /// One indexed batch query bounded by page size — never N+1.
    /// </summary>
    private async Task ResolveTargetNamesAsync(List<AuditLogDto> items, CancellationToken cancellationToken)
    {
        var targetIds = new List<long>();
        foreach (var item in items)
        {
            if (string.Equals(item.EntityType, "User", StringComparison.Ordinal)
                && long.TryParse(item.EntityId, out var targetId)
                && !targetIds.Contains(targetId))
            {
                targetIds.Add(targetId);
            }
        }

        if (targetIds.Count == 0)
        {
            return;
        }

        var targets = await _context.Users
            .AsNoTracking()
            .Where(u => targetIds.Contains(u.Id))
            .Select(u => new { u.Id, u.FullName, u.Email })
            .ToDictionaryAsync(u => u.Id, u => (u.FullName, u.Email), cancellationToken);

        for (var i = 0; i < items.Count; i++)
        {
            var item = items[i];
            if (string.Equals(item.EntityType, "User", StringComparison.Ordinal)
                && long.TryParse(item.EntityId, out var targetId)
                && targets.TryGetValue(targetId, out var target))
            {
                items[i] = item with { EntityName = target.FullName, EntityEmail = target.Email };
            }
        }
    }
}
