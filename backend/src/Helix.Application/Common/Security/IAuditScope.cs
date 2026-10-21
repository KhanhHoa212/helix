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
}
