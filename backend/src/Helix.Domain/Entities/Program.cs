using Helix.Domain.Common;
using Helix.Domain.Enums;

namespace Helix.Domain.Entities;

/// <summary>
/// Academic program containing courses.
/// Maps to DB table: programs
/// </summary>
public class Program : BaseEntity
{
    public string Name { get; set; } = string.Empty;

    public string? Description { get; set; }

    public ProgramStatus Status { get; set; } = ProgramStatus.Draft;

    public DateOnly? StartDate { get; set; }

    public DateOnly? EndDate { get; set; }

    public long? CoordinatorId { get; set; }

    public string? HopeSchoolLink { get; set; }

    /// <summary>
    /// When true, Hope School representatives can see this program's attendance and
    /// assignment-completion report. Set by a coordinator; off by default.
    /// </summary>
    public bool ShareReportWithHopeSchool { get; set; }

    // Navigation properties
    public virtual User? Coordinator { get; set; }

    public virtual ICollection<Course> Courses { get; set; } = new List<Course>();
}
