using Helix.Domain.Enums;

namespace Helix.Domain.Entities;

public class StudentAiMemory
{
    public long Id { get; set; }
    public long StudentId { get; set; }
    public User Student { get; set; } = null!;

    public string EffectiveCefrLevel { get; set; } = "A1";
    public CourseLevel EffectiveCourseLevel { get; set; } = CourseLevel.Beginner;

    // Lưu dưới dạng jsonb trong PostgreSQL
    /// <summary>No longer read or written (2026-11-24): goals come from the learning profile. Kept because the column is part of the
    /// retained schema contract every branch checks at startup (RetainedMigrationHistory); drop it once all branches have merged.</summary>
    public string CoreProfileJson { get; set; } = "{}";
    public string SkillMasteryJson { get; set; } = "{}";
    public string LearningMemoryJson { get; set; } = "{}";

    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset UpdatedAt { get; set; }
}