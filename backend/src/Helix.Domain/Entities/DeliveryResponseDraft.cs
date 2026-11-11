using Helix.Domain.Common;

namespace Helix.Domain.Entities;

public class DeliveryResponseDraft : BaseEntity
{
    public long DeliveryItemId { get; set; }
    public string ResponseJson { get; set; } = "{}";
    public long Revision { get; set; }
}
