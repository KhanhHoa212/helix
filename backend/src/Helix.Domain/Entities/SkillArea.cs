namespace Helix.Domain.Entities;

/// <summary>
/// Categorization of learning skills (e.g., Reading, Writing, Listening).
/// Maps to DB table: skill_areas
/// </summary>
public class SkillArea
{
    public int Id { get; set; }

    public string Name { get; set; } = string.Empty;

    // Navigation properties
    public virtual ICollection<Material> Materials { get; set; } = new List<Material>();

    public virtual ICollection<Assignment> Assignments { get; set; } = new List<Assignment>();
}
