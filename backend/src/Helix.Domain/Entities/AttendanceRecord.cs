using Helix.Domain.Common;
using Helix.Domain.Enums;

namespace Helix.Domain.Entities;

/// <summary>
/// Attendance record per session per student with lock support (24h grace period).
/// Maps to DB table: attendance_records
/// </summary>
public class AttendanceRecord : IHasUpdatedAt
{
    public long Id { get; set; }

    public long SessionId { get; set; }

    public long StudentId { get; set; }

    public AttendanceStatus Status { get; set; } = AttendanceStatus.Absent;

    public string? Note { get; set; }

    public long? RecordedBy { get; set; }

    public DateTimeOffset? RecordedAt { get; set; }

    public bool IsLocked { get; set; }

    public DateTimeOffset UpdatedAt { get; set; } = DateTimeOffset.UtcNow;

    // Navigation properties
    public virtual Session Session { get; set; } = null!;

    public virtual User Student { get; set; } = null!;

    public virtual User? Recorder { get; set; }
}
