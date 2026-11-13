using Helix.Domain.Common;

namespace Helix.Domain.Entities;

public class ContentSourceReference : BaseEntity
{
    public long? QuestionVersionId { get; set; }
    public long? StimulusVersionId { get; set; }
    public long SourceSegmentId { get; set; }
    public string Quote { get; set; } = "";
}
