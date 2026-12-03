using Helix.Application.Contracts.Persistence;
using Helix.Domain.Entities;

namespace Helix.Application.Common.Security;

/// <summary>
/// Scoped bridge between <c>AuditBehavior</c> (which creates the audit row before
/// the handler runs) and handlers (which observe old→new values and enrich it).
/// Same <c>DbContext</c> lifetime → the enrichment commits in the handler's own
/// <c>SaveChangesAsync</c>: no extra roundtrips, no new failure modes.
/// Register as Scoped (per request). Never Singleton — it carries per-request state.
/// </summary>
public interface IAuditScope
{
    AuditLog? Current { get; set; }
}

public sealed class AuditScope : IAuditScope
{
    public AuditLog? Current { get; set; }
}

public static class AuditScopeExtensions
{
    private const int MaxEntityIdLength = 50;
    private const int MaxDetailsLength = 1000;

    /// <summary>
    /// Records the full change on the pending audit row. No-op when no auditable
    /// command is in flight (e.g. plain unit tests without the behavior).
    /// Values are truncated to the audit_logs column limits (defense in depth).
    /// </summary>
    public static void Enrich(this IAuditScope scope, string? entityId, string? details)
    {
        if (scope.Current is null)
        {
            return;
        }

        if (entityId is not null)
        {
            scope.Current.EntityId = entityId.Length <= MaxEntityIdLength ? entityId : entityId[..MaxEntityIdLength];
        }

        if (details is not null)
        {
            scope.Current.Details = details.Length <= MaxDetailsLength ? details : details[..MaxDetailsLength];
        }
    }

    /// <summary>
    /// Adds one more audit row for a record a command created besides the one it declares (for example the program and
    /// course a class bundle creates). The row copies the actor and network metadata of the pending row and is added to
    /// the same context, so it commits or rolls back with the handler's own <c>SaveChangesAsync</c>.
    /// No-op when no auditable command is in flight.
    /// </summary>
    public static AuditLog? AddRelated(this IAuditScope scope, IApplicationDbContext context,
        string action, string entityType, string entityId, string? details)
    {
        if (scope.Current is not { } pending)
        {
            return null;
        }

        var log = new AuditLog
        {
            ActorUserId = pending.ActorUserId,
            Action = action,
            EntityType = entityType,
            EntityId = entityId.Length <= MaxEntityIdLength ? entityId : entityId[..MaxEntityIdLength],
            Details = details is null || details.Length <= MaxDetailsLength ? details : details[..MaxDetailsLength],
            IpAddress = pending.IpAddress,
            UserAgent = pending.UserAgent,
        };
        context.AuditLogs.Add(log);
        return log;
    }
}
