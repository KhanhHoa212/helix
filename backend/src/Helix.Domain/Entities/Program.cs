using Helix.Domain.Common;
using Helix.Domain.Enums;

namespace Helix.Domain.Entities;

public class Program : BaseAuditableEntity
{
    public string Name { get; set; } = string.Empty;

    public string? Description { get; set; }

    public DateTime StartDate { get; set; }

    public DateTime? EndDate { get; set; }

    public ProgramStatus Status { get; set; } = ProgramStatus.Active;

    // Navigation properties
    public virtual ICollection<Course> Courses { get; set; } = new List<Course>();
}
