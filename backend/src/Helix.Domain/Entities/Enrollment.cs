using Helix.Domain.Enums;

namespace Helix.Domain.Entities;

/// <summary>
/// Student enrollment in a class with transfer support.
/// Maps to DB table: enrollments
/// </summary>
public class Enrollment
{
    public long Id { get; set; }

    public long StudentId { get; set; }

    public long ClassId { get; set; }

    public EnrollmentStatus Status { get; set; } = EnrollmentStatus.Active;

    public DateTimeOffset EnrolledAt { get; set; } = DateTimeOffset.UtcNow;

    public DateTimeOffset? UnenrolledAt { get; set; }

    public long? TransferredToClassId { get; set; }

    // Navigation properties
    public virtual User Student { get; set; } = null!;

    public virtual Class Class { get; set; } = null!;

    public virtual Class? TransferredToClass { get; set; }
}
