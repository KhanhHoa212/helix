using Helix.Domain.Common;

namespace Helix.Domain.Entities;

public class DeliveryResponse : BaseEntity
{
    public long DeliveryItemId { get; set; }
    public long QuestionVersionId { get; set; }
    public string ResponsePayloadJson { get; set; } = "{}";
    public DateTimeOffset SubmittedAt { get; set; } = DateTimeOffset.UtcNow;
    public int? ElapsedMilliseconds { get; set; }
    public string AssistanceFlagsJson { get; set; } = "{}";
}
