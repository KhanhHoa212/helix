using Helix.Domain.Common;

namespace Helix.Domain.Entities;

public class ResponseSelectedOption : BaseEntity
{
    public long ResponseId { get; set; }
    public long QuestionVersionId { get; set; }
    public string OptionKey { get; set; } = "";
    /// <summary>Lets an answer and its selections be saved in one round trip; null when only the id is known.</summary>
    public virtual DeliveryResponse? Response { get; set; }
}
