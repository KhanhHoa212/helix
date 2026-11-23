using Helix.Domain.Common;

namespace Helix.Domain.Entities;

public class PlacementResultFeedback : BaseEntity
{
    public long ResultEstimateId { get; set; }
    public string Language { get; set; } = "en";
    public string Status { get; set; } = "Pending";
    public string Model { get; set; } = "";
    public string PromptVersion { get; set; } = "placement-summary-v1";
    public string SummaryJson { get; set; } = "{}";
    public string EvidenceFingerprint { get; set; } = "";
    public string? ErrorCode { get; set; }
    public DateTimeOffset? LeaseUntil { get; set; }
    public DateTimeOffset? FinishedAt { get; set; }
}
