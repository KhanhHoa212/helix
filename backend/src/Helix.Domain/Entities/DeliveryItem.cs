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
}
