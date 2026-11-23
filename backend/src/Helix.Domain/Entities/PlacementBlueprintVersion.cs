using Helix.Domain.Common;

namespace Helix.Domain.Entities;

public class PlacementBlueprintVersion : BaseEntity
{
    public string Code { get; set; } = "";
    public int VersionNumber { get; set; } = 1;
    public long BankId { get; set; }
    public string ScopeKey { get; set; } = "global";
    public string Status { get; set; } = "Draft";
    public int SchemaVersion { get; set; } = 1;
    public string AlgorithmVersion { get; set; } = "";
    public string CoverageJson { get; set; } = "{}";
    public string RoutingJson { get; set; } = "{}";
    public string StoppingPolicyJson { get; set; } = "{}";
    public string TimePolicyJson { get; set; } = "{}";
    public string ReleasePolicyJson { get; set; } = "{}";
    public DateTimeOffset? PublishedAt { get; set; }
    public long CreatedBy { get; set; }
}
