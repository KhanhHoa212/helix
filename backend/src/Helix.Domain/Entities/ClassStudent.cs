using Helix.Domain.Common;

namespace Helix.Domain.Entities;

/// <summary>
/// Join table entity for many-to-many relationship between Class and Student.
/// </summary>
public class ClassStudent : BaseEntity
{
    public Guid ClassId { get; set; }

    public Guid StudentId { get; set; }

    public DateTime EnrolledAt { get; set; } = DateTime.UtcNow;

    // Navigation properties
    public virtual Class Class { get; set; } = null!;

    public virtual Student Student { get; set; } = null!;
}
