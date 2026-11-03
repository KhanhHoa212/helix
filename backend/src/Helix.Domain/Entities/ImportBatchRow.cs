using Helix.Domain.Common;
using Helix.Domain.Enums;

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

    public long? MatchedUserId { get; set; }
    public ImportRowReviewStatus ReviewStatus { get; set; } = ImportRowReviewStatus.Pending;
    public long? ReviewedById { get; set; }
    public DateTimeOffset? ReviewedAt { get; set; }
    public string? RejectionReason { get; set; }
    public long? EnrollmentId { get; set; }

    public virtual ImportBatch ImportBatch { get; set; } = null!;
    public virtual User? CreatedUser { get; set; }
    public virtual User? MatchedUser { get; set; }
    public virtual User? ReviewedBy { get; set; }
    public virtual Enrollment? Enrollment { get; set; }
}
