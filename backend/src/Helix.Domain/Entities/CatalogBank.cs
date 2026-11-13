using Helix.Domain.Common;

namespace Helix.Domain.Entities;

public class CatalogBank : BaseEntity
{
    public long BankId { get; set; }
    public string Status { get; set; } = "Draft";
    public long ManagedBy { get; set; }
    public string ManagementScope { get; set; } = "Legacy";
    // Preparing an authoring bank must never disable the existing Student entry flow.
    // A separate, controlled delivery rollout sets these fields once the replacement is ready.
    public DateTimeOffset? LegacyPlacementRetiredAt { get; set; }
    public long? LegacyPlacementRetiredBy { get; set; }
    public virtual QuestionBank Bank { get; set; } = null!;
}
