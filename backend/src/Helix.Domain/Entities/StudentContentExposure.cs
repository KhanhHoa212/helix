using Helix.Domain.Common;

namespace Helix.Domain.Entities;

public class StudentContentExposure : BaseEntity
{
    public long StudentId { get; set; }
    public long BlockId { get; set; }
    public long? QuestionFamilyId { get; set; }
    public long? StimulusId { get; set; }
    public DateTimeOffset DeliveredAt { get; set; } = DateTimeOffset.UtcNow;
}
