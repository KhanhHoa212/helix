using Helix.Domain.Common;

namespace Helix.Domain.Entities;

public class DeliveryBlock : BaseEntity
{
    public long? ActivityStepId { get; set; }
    public long? PlanStepId { get; set; }
    public long? AssessmentAttemptId { get; set; }
    public long? StudySessionId { get; set; }
    public int SequenceNo { get; set; }
    public long QuestionSetVersionId { get; set; }
    public string PolicySnapshotJson { get; set; } = "{}";
    public string IdempotencyKey { get; set; } = "";
    public DateTimeOffset SelectedAt { get; set; } = DateTimeOffset.UtcNow;
    public DateTimeOffset? DeliveredAt { get; set; }
    public string Status { get; set; } = "Allocated";
    public long Revision { get; set; }
}
