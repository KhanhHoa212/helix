using Helix.Domain.Common;
using Helix.Domain.Enums;

namespace Helix.Domain.Entities;

/// <summary>
/// Teaching class within a course, assigned to a mentor.
/// Maps to DB table: classes
/// </summary>
public class Class : BaseEntity
{
    public long CourseId { get; set; }

    public string Name { get; set; } = string.Empty;

    public long? MentorId { get; set; }

    public short Capacity { get; set; } = 30;

    public ClassStatus Status { get; set; } = ClassStatus.Upcoming;

    public DateOnly? StartDate { get; set; }

    public DateOnly? EndDate { get; set; }

    public string? SchedulePattern { get; set; }

    public List<ClassScheduleSlot>? ScheduleSlots { get; set; }

    // Navigation properties
    public virtual Course Course { get; set; } = null!;

    public virtual User? Mentor { get; set; }

    public virtual ICollection<Session> Sessions { get; set; } = new List<Session>();

    public virtual ICollection<Enrollment> Enrollments { get; set; } = new List<Enrollment>();

    public virtual ICollection<Assignment> Assignments { get; set; } = new List<Assignment>();

    public virtual ICollection<Material> Materials { get; set; } = new List<Material>();
}
