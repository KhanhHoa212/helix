using Helix.Domain.Common;

namespace Helix.Domain.Entities;

/// <summary>
/// Append-only security audit trail (BR-42: never updated). Rows are never deleted by
/// application code, with one decided exception: <c>AuditLogArchiveWorker</c> moves whole
/// months older than <c>AuditArchive:HotDays</c> into a verified zip in R2 and then deletes
/// them; the file is the record for those months (see <c>audit_log_archives</c>).
/// Written automatically by <c>AuditBehavior</c> for commands that opt in via
/// <c>IAuditableCommand</c>. Only safe metadata is stored — never request
/// payloads, passwords or tokens.
/// Maps to DB table: audit_logs
/// </summary>
public class AuditLog : BaseEntity
{
    /// <summary>Admin/staff who performed the action (server-side JWT, BR-06). Null for system actions.</summary>
    public long? ActorUserId { get; set; }

    /// <summary>Namespaced action, e.g. "User.Created". Growing set — no DB check constraint by design.</summary>
    public string Action { get; set; } = string.Empty;

    public string? EntityType { get; set; }

    /// <summary>String to fit any key shape (long ids, composite keys, external refs).</summary>
    public string? EntityId { get; set; }

    /// <summary>Safe human-readable summary. Must never contain secrets.</summary>
    public string? Details { get; set; }

    /// <summary>Server-observed client IP (never client-provided, BR-06).</summary>
    public string? IpAddress { get; set; }

    public string? UserAgent { get; set; }

    // Navigation properties
    public virtual User? Actor { get; set; }
}
