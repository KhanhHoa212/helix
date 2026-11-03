using Helix.Domain.Common;
using Helix.Domain.Enums;

namespace Helix.Domain.Entities;

public class ImportBatch : BaseEntity
{
    public long SubmittedById { get; set; }
    public long? ClassId { get; set; }
    public Guid ClientRequestId { get; set; }
    public string PayloadHash { get; set; } = string.Empty;
    public string? FileName { get; set; }
    public ImportBatchStatus Status { get; set; } = ImportBatchStatus.Pending;
    public int TotalRecords { get; set; }
    public long? ReviewedById { get; set; }
    public DateTimeOffset? ReviewedAt { get; set; }
    public string? RejectionReason { get; set; }

    public virtual User SubmittedBy { get; set; } = null!;
    public virtual User? ReviewedBy { get; set; }
    public virtual Class? Class { get; set; }
    public virtual ICollection<ImportBatchRow> Rows { get; set; } = new List<ImportBatchRow>();
}
