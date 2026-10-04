using Helix.Domain.Common;

namespace Helix.Domain.Entities;

public class AssetOperationLog : BaseEntity
{
    public string OperationType { get; set; } = string.Empty;
    public string TargetKey { get; set; } = string.Empty;
    public string? SourceKey { get; set; }
    public long? EntityId { get; set; }
    public string EntityType { get; set; } = string.Empty;
    public string Status { get; set; } = "pending";
    public int RetryCount { get; set; } = 0;
    public string? ErrorMessage { get; set; }
}
