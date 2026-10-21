using Helix.Domain.Common;

namespace Helix.Domain.Entities;

public sealed class CourseAttendancePolicy : IHasUpdatedAt
{
    public long CourseId { get; set; }
    // Null means no configured limit; zero means no absences allowed.
    public int? MaxAbsences { get; set; }
    public long UpdatedBy { get; set; }
    public DateTimeOffset UpdatedAt { get; set; }
    public Course Course { get; set; } = null!;
    public User Updater { get; set; } = null!;
}
