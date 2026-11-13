using Helix.Domain.Common;

namespace Helix.Domain.Entities;

public class AssessmentDeliveryConfig : BaseEntity
{
    public long AssessmentId { get; set; }
    public long BlueprintVersionId { get; set; }
}
