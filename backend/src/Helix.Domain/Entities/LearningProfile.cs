using Helix.Domain.Common;

namespace Helix.Domain.Entities;

/// <summary>
/// What a student wants from English: free-text goals (one per line) and the skill areas they want to focus on, edited on the
/// proficiency page. The self-assessed level, devices, schedule and completion flag of the old learning profile page were dropped on
/// 2026-11-24 (placement measures the level; nothing used the rest).
/// </summary>
public class LearningProfile : BaseEntity
{
    public long StudentId { get; set; }
    public string? LearningGoals { get; set; }
    /// <summary>JSON array of skill area ids.</summary>
    public string? TargetSkills { get; set; }

    // Navigation properties
    public virtual User Student { get; set; } = null!;
}
