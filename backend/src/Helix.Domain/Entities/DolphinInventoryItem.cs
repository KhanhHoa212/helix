using Helix.Domain.Common;

namespace Helix.Domain.Entities;

/// <summary>Something the student has bought for their dolphin: a wearable, decor, a Forge material or food in the locker.</summary>
public class DolphinInventoryItem : BaseEntity
{
    public long DolphinId { get; set; }

    public string ItemKey { get; set; } = string.Empty;

    public int Quantity { get; set; } = 1;

    public virtual StudentDolphin Dolphin { get; set; } = null!;
}
