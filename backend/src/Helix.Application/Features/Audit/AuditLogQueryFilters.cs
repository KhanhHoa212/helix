using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.Audit.DTOs;
using Helix.Application.Features.Auth.Common;
using Helix.Domain.Entities;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Audit;

/// <summary>
/// Shared filter/projection logic for audit-trail reads so the paged list
/// and the CSV export can never drift apart (same predicates, same ordering).
/// </summary>
internal static class AuditLogQueryFilters
{
    /// <summary>
    /// CSV is plain text (~300 bytes/row): 20k rows stay under ~10 MB.
    /// </summary>
    public const int CsvMaxRows = 20000;

    /// <summary>
    /// XLSX keeps a full cell DOM in memory (ClosedXML): capped lower so one
    /// export can never balloon the worker process.
    /// </summary>
    public const int XlsxMaxRows = 10000;

    /// <summary>Drops successful and failed sign-ins so changes are not buried under them.</summary>
    public static IQueryable<AuditLog> ExcludeSignIns(IQueryable<AuditLog> query) =>
        query.Where(a => a.Action != AuthAuditLog.LoginSucceeded && a.Action != AuthAuditLog.LoginFailed);

    public static IQueryable<AuditLog> ApplyScalarFilters(
        IQueryable<AuditLog> query,
        long? actorUserId,
        string? action,
        string? entityType,
        DateTimeOffset? from,
        DateTimeOffset? to)
    {
        if (actorUserId.HasValue)
        {
            query = query.Where(a => a.ActorUserId == actorUserId.Value);
        }

        if (!string.IsNullOrWhiteSpace(action))
        {
            var actionValue = action.Trim();
            query = query.Where(a => a.Action == actionValue);
        }

        if (!string.IsNullOrWhiteSpace(entityType))
        {
            var entityTypeValue = entityType.Trim();
            query = query.Where(a => a.EntityType == entityTypeValue);
        }

        if (from.HasValue)
        {
            query = query.Where(a => a.CreatedAt >= from.Value);
        }

        if (to.HasValue)
        {
            query = query.Where(a => a.CreatedAt <= to.Value);
        }

        return query;
    }

    /// <summary>
    /// Hard bound for the user match behind audit search. The ids feed
    /// IN-clauses, so an unbounded match (e.g. searching "a") would hand
    /// PostgreSQL tens of thousands of parameters and stall its planner.
    /// </summary>
    public const int SearchMaxMatchedUsers = 500;

    /// <summary>
    /// One bounded user lookup so both the actor-side and the target-side
    /// search predicates stay IN-clauses instead of dependent subqueries.
    /// Overly broad terms fail fast with 400 instead of silently truncating
    /// the match (which would drop audit rows without telling the admin).
    /// </summary>
    public static async Task<List<long>> FindMatchingUserIdsAsync(
        IApplicationDbContext context,
        string? searchTerm,
        CancellationToken cancellationToken)
    {
        if (string.IsNullOrWhiteSpace(searchTerm))
        {
            return new List<long>();
        }

        var search = searchTerm.Trim().ToLower();
        var matches = context.Users
            .AsNoTracking()
            .Where(u => u.FullName.ToLower().Contains(search) ||
                        u.Email.ToLower().Contains(search));

        var matchCount = await matches.CountAsync(cancellationToken);
        if (matchCount > SearchMaxMatchedUsers)
        {
            throw new ValidationException(
                "SearchTerm",
                $"Search matched {matchCount:N0} accounts. Please refine the search term.");
        }

        return await matches
            .Select(u => u.Id)
            .Take(SearchMaxMatchedUsers)
            .ToListAsync(cancellationToken);
    }

    public static IQueryable<AuditLog> ApplySearchFilter(
        IQueryable<AuditLog> query,
        List<long> matchedIds)
    {
        var matchedIdStrings = matchedIds.Select(id => id.ToString()).ToList();
        return query.Where(a =>
            (a.ActorUserId.HasValue && matchedIds.Contains(a.ActorUserId.Value)) ||
            (a.EntityType == "User" && a.EntityId != null && matchedIdStrings.Contains(a.EntityId)));
    }

    /// <summary>
    /// Human-readable (Vietnamese) filter summary shared by CSV/XLSX metadata headers and
    /// export telemetry. Safe metadata only — values are length-capped upstream.
    /// </summary>
    public static string DescribeFilters(
        string? action,
        string? entityType,
        string? searchTerm,
        DateTimeOffset? from,
        DateTimeOffset? to,
        bool excludeSignIns = false)
    {
        var parts = new List<string>
        {
            string.IsNullOrWhiteSpace(action) ? "Tất cả thao tác" : $"Thao tác: {AuditActionLabels.Resolve(action.Trim())}",
            string.IsNullOrWhiteSpace(entityType) ? "Tất cả thực thể" : $"Thực thể: {AuditActionLabels.ResolveEntity(entityType.Trim())}",
        };

        if (!string.IsNullOrWhiteSpace(searchTerm))
        {
            parts.Add($"Tìm kiếm: \"{searchTerm.Trim()}\"");
        }

        parts.Add(from.HasValue || to.HasValue
            ? $"Ngày: {from:dd/MM/yyyy} - {to:dd/MM/yyyy}" : "Tất cả thời gian");

        if (excludeSignIns)
        {
            parts.Add("Ẩn đăng nhập");
        }

        return string.Join(", ", parts);
    }

    /// <summary>
    /// Display formatting shared by CSV/XLSX exports (mirrors the friendly
    /// labels of the audit-trail UI).
    /// </summary>
    public static string FormatOperator(AuditLogDto row)
    {
        var name = row.ActorName ?? "Hệ thống";
        if (!string.IsNullOrWhiteSpace(row.ActorEmail))
        {
            return $"{name} ({row.ActorEmail})";
        }

        return row.ActorUserId.HasValue ? $"{name} (Người dùng #{row.ActorUserId.Value})" : name;
    }

    public static string FormatTarget(AuditLogDto row)
    {
        var name = row.EntityName ?? row.EntityEmail ?? (row.EntityId is not null ? $"Tài khoản #{row.EntityId}" : "Hệ thống");
        if (!string.IsNullOrWhiteSpace(row.EntityEmail) && !string.IsNullOrWhiteSpace(row.EntityName))
        {
            return $"{name} ({row.EntityEmail})";
        }

        return name;
    }

    public static string FormatIp(string? ip)
    {
        if (string.IsNullOrWhiteSpace(ip))
        {
            return "—";
        }

        return ip is "::1" or "127.0.0.1" ? "Localhost (máy chủ)" : ip;
    }

    /// <summary>
    /// Newest first with deterministic tie-breaker. Actor name is left-joined:
    /// audit rows survive their actor (SetNull), so the join must tolerate nulls.
    /// </summary>
    public static async Task<List<AuditLogDto>> ToOrderedDtosAsync(
        IQueryable<AuditLog> filteredQuery,
        IApplicationDbContext context,
        int skip,
        int take,
        CancellationToken cancellationToken)
    {
        var items = await filteredQuery
            .OrderByDescending(a => a.CreatedAt)
            .ThenByDescending(a => a.Id)
            .Skip(skip)
            .Take(take)
            .GroupJoin(
                context.Users.AsNoTracking(),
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

        await ResolveTargetNamesAsync(items, context, cancellationToken);

        return items;
    }

    /// <summary>
    /// Fills <c>EntityName</c> so admins see WHO was affected, not just an id.
    /// One indexed batch query bounded by page size — never N+1.
    /// </summary>
    public static async Task ResolveTargetNamesAsync(
        List<AuditLogDto> items,
        IApplicationDbContext context,
        CancellationToken cancellationToken)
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

        var targets = await context.Users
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
