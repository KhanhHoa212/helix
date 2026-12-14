using Helix.Domain.Common;
using Helix.Domain.Enums;

namespace Helix.Domain.Entities;

/// <summary>
/// Manifest of one archived audit-log month (Vietnam calendar month, end exclusive).
/// The storage key never leaves the backend.
/// </summary>
public class AuditLogArchive : BaseEntity
{
    public string Period { get; set; } = "";
    public DateTimeOffset PeriodStart { get; set; }
    public DateTimeOffset PeriodEnd { get; set; }
    public string StorageKey { get; set; } = "";
    public AuditLogArchiveStatus Status { get; set; } = AuditLogArchiveStatus.Exporting;
    public int? RowCount { get; set; }
    public long? LastAuditLogId { get; set; }
    public long? ByteSize { get; set; }
    public string? Sha256 { get; set; }
    public int Attempts { get; set; }
    public string? FailureCode { get; set; }
    public DateTimeOffset? CompletedAt { get; set; }
}
