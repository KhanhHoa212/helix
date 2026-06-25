using Helix.Domain.Common;
using Helix.Domain.Enums;

namespace Helix.Domain.Entities;

public class Submission : BaseAuditableEntity
{
    public Guid AssignmentId { get; set; }

    public Guid StudentId { get; set; }

    public string? Content { get; set; }

    public string? FileUrl { get; set; }

    public decimal? Score { get; set; }

    public string? Feedback { get; set; }

    public DateTime SubmittedAt { get; set; } = DateTime.UtcNow;

    public SubmissionStatus Status { get; set; } = SubmissionStatus.Submitted;

    // Navigation properties
    public virtual Assignment Assignment { get; set; } = null!;

    public virtual Student Student { get; set; } = null!;
}
