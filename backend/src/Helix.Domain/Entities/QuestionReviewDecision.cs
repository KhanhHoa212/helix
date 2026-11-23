using Helix.Domain.Common;

namespace Helix.Domain.Entities;

public class QuestionReviewDecision : BaseEntity
{
    public long QuestionVersionId { get; set; }
    public string Decision { get; set; } = "NeedsChanges";
    public long ReviewerId { get; set; }
    public string Comment { get; set; } = "";
    public string ContentHash { get; set; } = "";
}
