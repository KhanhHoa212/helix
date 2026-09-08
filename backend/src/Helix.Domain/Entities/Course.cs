using Helix.Domain.Common;
using Helix.Domain.Enums;

namespace Helix.Domain.Entities;

/// <summary>
/// Course within a program, defines learning level and goal.
/// Maps to DB table: courses
/// </summary>
public class Course : BaseEntity
{
    public long ProgramId { get; set; }

    public string Name { get; set; } = string.Empty;

    public CourseLevel Level { get; set; }

    public string? Goal { get; set; }

    public string? Description { get; set; }

    public CourseStatus Status { get; set; } = CourseStatus.Active;

    // Navigation properties
    public virtual Program Program { get; set; } = null!;

    public virtual ICollection<Class> Classes { get; set; } = new List<Class>();
}
