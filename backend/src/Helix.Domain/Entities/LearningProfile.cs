using Helix.Domain.Common;

namespace Helix.Domain.Entities;

public class LearningProfile : BaseEntity
{
    public long StudentId { get; set; }

    public string PreferredSchedule { get; set; } = "{}";

    public string? LearningGoals { get; set; }

    public string? SelfAssessedLevel { get; set; }

    public string? TargetSkills { get; set; }

    public string? DeviceAvailability { get; set; }

    public bool IsCompleted { get; set; }

    // Navigation properties
    public virtual User Student { get; set; } = null!;
}
