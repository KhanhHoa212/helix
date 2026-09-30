using Helix.Domain.Common;

namespace Helix.Domain.Entities;

public class ImportBatchRow : BaseEntity
{
    public long ImportBatchId { get; set; }
    public int SourceRowNumber { get; set; }
    public string FullName { get; set; } = string.Empty;
    public string Email { get; set; } = string.Empty;
    public string? Phone { get; set; }
    // A unique reservation while the parent batch is Pending; released on review.
    public string? PendingEmail { get; set; }
    public long? CreatedUserId { get; set; }

    public virtual ImportBatch ImportBatch { get; set; } = null!;
    public virtual User? CreatedUser { get; set; }
}
