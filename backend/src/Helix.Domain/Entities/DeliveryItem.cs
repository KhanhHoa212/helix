using Helix.Domain.Common;

namespace Helix.Domain.Entities;

public class DeliveryItem : BaseEntity
{
    public long BlockId { get; set; }
    public long QuestionVersionId { get; set; }
    public int SequenceNo { get; set; }
    public decimal MaxPointsSnapshot { get; set; }
    public string OptionOrderJson { get; set; } = "[]";
    public string SelectionReasonJson { get; set; } = "{}";
    /// <summary>Lets a block and its items be saved in one round trip; null when only the id is known.</summary>
    public virtual DeliveryBlock? Block { get; set; }
}
