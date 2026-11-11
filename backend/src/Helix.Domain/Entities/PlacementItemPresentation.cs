using Helix.Domain.Common;

namespace Helix.Domain.Entities;

/// <summary>Append-only record of the question actually exposed to a learner.</summary>
public class PlacementItemPresentation : BaseEntity
{
    public long DeliveryItemId { get; set; }
    public DateTimeOffset PresentedAt { get; set; } = DateTimeOffset.UtcNow;
    public string AbilitySnapshotJson { get; set; } = "{}";
}
