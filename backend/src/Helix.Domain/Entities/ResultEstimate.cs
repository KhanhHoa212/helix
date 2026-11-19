using Helix.Domain.Common;

namespace Helix.Domain.Entities;

public class ResultEstimate : BaseEntity
{
    public long AttemptId { get; set; }
    public long? LegacyResultId { get; set; }
    public int RevisionNumber { get; set; } = 1;
    public bool IsCurrent { get; set; } = true;
    public int SchemaVersion { get; set; } = 2;
    public string EstimationStatus { get; set; } = "InsufficientEvidence";
    public string? EstimatedCefr { get; set; }
    public decimal? EarnedPoints { get; set; }
    public decimal? MaxPoints { get; set; }
    public string MethodVersion { get; set; } = "";
    public string EstimatedScopeJson { get; set; } = "{}";
    public string EvidenceSummaryJson { get; set; } = "{}";
}
