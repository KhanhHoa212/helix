using Helix.Domain.Common;
using Helix.Domain.Enums;

namespace Helix.Domain.Entities;

/// <summary>
/// Individual teaching session within a class.
/// Maps to DB table: sessions
/// </summary>
public class Session : BaseEntity
{
    public long ClassId { get; set; }

    public long MentorId { get; set; }

    public DateOnly SessionDate { get; set; }

    public TimeOnly StartTime { get; set; }

    public TimeOnly EndTime { get; set; }

    public SessionStatus Status { get; set; } = SessionStatus.Upcoming;

    public string? Title { get; set; }

    public string? MeetingLink { get; set; }

    public string? RecordingLink { get; set; }

    public string? Notes { get; set; }

    // Navigation properties
    public virtual Class Class { get; set; } = null!;

    public virtual User Mentor { get; set; } = null!;

    public virtual ICollection<AttendanceRecord> AttendanceRecords { get; set; } = new List<AttendanceRecord>();

    public virtual ICollection<SessionMaterial> SessionMaterials { get; set; } = new List<SessionMaterial>();

    public virtual ICollection<Assignment> Assignments { get; set; } = new List<Assignment>();
}
