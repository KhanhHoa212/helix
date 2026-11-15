using Helix.Domain.Common;

namespace Helix.Domain.Entities;

public class StudySession : BaseEntity
{
    public long? PlanId { get; set; }
    public long? CurrentPlanStepId { get; set; }
    public long StudentId { get; set; }
    public string Status { get; set; } = "Running";
    public DateTimeOffset StartedAt { get; set; } = DateTimeOffset.UtcNow;
    public DateTimeOffset LastActiveAt { get; set; } = DateTimeOffset.UtcNow;
    public DateTimeOffset? CompletedAt { get; set; }
    public long Revision { get; set; }
}
