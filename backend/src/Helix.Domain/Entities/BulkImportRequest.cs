using Helix.Domain.Common;

namespace Helix.Domain.Entities;

/// <summary>
/// Idempotency record for admin bulk-import confirm.
/// A retried confirm with the same (submitter, request key) and payload hash
/// returns the stored result instead of creating duplicate accounts.
/// Maps to DB table: bulk_import_requests
/// </summary>
public class BulkImportRequest : BaseEntity
{
    public long SubmittedById { get; set; }
    public Guid ClientRequestId { get; set; }
    public string PayloadHash { get; set; } = string.Empty;
    public string? FileName { get; set; }
    public int CreatedCount { get; set; }

    /// <summary>JSON snapshot of created users (id, name, email) for replay responses.</summary>
    public string CreatedUsersJson { get; set; } = "[]";

    public virtual User SubmittedBy { get; set; } = null!;
}
