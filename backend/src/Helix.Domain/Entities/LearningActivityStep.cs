using Helix.Domain.Common;

namespace Helix.Domain.Entities;

public class LearningActivityStep : BaseEntity
{
    public long ActivityVersionId { get; set; }
    public int SequenceNo { get; set; }
    public string Kind { get; set; } = "Explanation";
    public long? QuestionSetVersionId { get; set; }
    public long? StimulusVersionId { get; set; }
    public string? InstructionText { get; set; }
    public string MetadataJson { get; set; } = "{}";
}
