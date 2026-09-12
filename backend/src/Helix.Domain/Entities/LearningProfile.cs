using Helix.Domain.Common;

namespace Helix.Domain.Entities;

/// <summary>
/// Student Learning Profile containing preferences and self-assessment for placement matching.
/// Maps to DB table: learning_profiles
/// </summary>
public class LearningProfile : BaseEntity
{
    public long StudentId { get; set; }

    /// <summary>
    /// Stored as JSON string or jsonb.
    /// E.g., {"Mon": ["Morning", "Evening"], "Wed": ["Morning"]}
    /// </summary>
    public string PreferredSchedule { get; set; } = "{}";

    /// <summary>
    /// Student's learning goals.
    /// </summary>
    public string? LearningGoals { get; set; }

    /// <summary>
    /// Student's self assessed level.
    /// </summary>
    public string? SelfAssessedLevel { get; set; }

    /// <summary>
    /// Whether the profile has been fully completed by the student.
    /// </summary>
    public bool IsCompleted { get; set; }

    // Navigation properties
    public virtual User Student { get; set; } = null!;
}
