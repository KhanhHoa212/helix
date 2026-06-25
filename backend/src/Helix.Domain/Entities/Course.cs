using Helix.Domain.Common;

namespace Helix.Domain.Entities;

public class Course : BaseAuditableEntity
{
    public string Name { get; set; } = string.Empty;

    public string? Description { get; set; }

    public string CourseCode { get; set; } = string.Empty;

    public int Credits { get; set; }

    public Guid ProgramId { get; set; }

    // Navigation properties
    public virtual Program Program { get; set; } = null!;

    public virtual ICollection<Class> Classes { get; set; } = new List<Class>();
}
