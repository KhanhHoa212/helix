using Helix.Domain.Common;
using Helix.Domain.Enums;

namespace Helix.Domain.Entities;

public class Class : BaseAuditableEntity
{
    public string Name { get; set; } = string.Empty;

    public string ClassCode { get; set; } = string.Empty;

    public string? Room { get; set; }

    public string? Schedule { get; set; }

    public DateTime StartDate { get; set; }

    public DateTime? EndDate { get; set; }

    public ClassStatus Status { get; set; } = ClassStatus.Scheduled;

    public Guid CourseId { get; set; }

    public Guid? MentorId { get; set; }

    // Navigation properties
    public virtual Course Course { get; set; } = null!;

    public virtual Mentor? Mentor { get; set; }

    public virtual ICollection<ClassStudent> ClassStudents { get; set; } = new List<ClassStudent>();

    public virtual ICollection<Assignment> Assignments { get; set; } = new List<Assignment>();

    public virtual ICollection<Attendance> Attendances { get; set; } = new List<Attendance>();
}
