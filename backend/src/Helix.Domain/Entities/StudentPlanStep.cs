using Helix.Domain.Common;

namespace Helix.Domain.Entities;

public class StudentPlanStep : BaseEntity
{
    public long PlanId { get; set; }
    public long ActivityVersionId { get; set; }
    public int SequenceNo { get; set; }
    public string Status { get; set; } = "Queued";
    public string RecommendationReasonJson { get; set; } = "{}";
    public long? ReviewOfStepId { get; set; }
    public DateTimeOffset? StartedAt { get; set; }
    public DateTimeOffset? CompletedAt { get; set; }
}
