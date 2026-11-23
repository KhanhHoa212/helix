using Helix.Domain.Common;

namespace Helix.Domain.Entities;

public class AttemptDeliverySnapshot : BaseEntity
{
    public long AttemptId { get; set; }
    public long BlueprintVersionId { get; set; }
    public string AlgorithmVersion { get; set; } = "";
    public string PolicySnapshotJson { get; set; } = "{}";
    public long ProgressRevision { get; set; }
}
