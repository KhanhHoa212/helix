using Helix.Domain.Common;
using Helix.Domain.Enums;

namespace Helix.Domain.Entities;

public class Attendance : BaseAuditableEntity
{
    public Guid ClassId { get; set; }

    public Guid StudentId { get; set; }

    public DateTime SessionDate { get; set; }

    public AttendanceStatus Status { get; set; } = AttendanceStatus.Present;

    public string? Note { get; set; }

    // Navigation properties
    public virtual Class Class { get; set; } = null!;

    public virtual Student Student { get; set; } = null!;
}
