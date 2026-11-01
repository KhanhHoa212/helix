using Helix.Domain.Common;
using Helix.Domain.Enums;

namespace Helix.Domain.Entities;

/// <summary>
/// Attendance record per session per student; mentor edits close at Vietnam-local midnight.
/// Maps to DB table: attendance_records
/// </summary>
public class AttendanceRecord : IHasUpdatedAt
{
    public long Id { get; set; }

    public long SessionId { get; set; }

    public long StudentId { get; set; }

    // No default decision: every new result must be explicitly supplied.
    public AttendanceStatus Status { get; set; } = (AttendanceStatus)(-1);

    public AttendanceConfirmationState ConfirmationState { get; set; } = AttendanceConfirmationState.NeedsReview;

    public AttendanceRecordingSource RecordingSource { get; set; } = AttendanceRecordingSource.Manual;

    public string? CorrectionReason { get; set; }

    public string? Note { get; set; }

    // Actor and timestamp of the latest persisted decision; prior writes use the audit trail.
    public long? RecordedBy { get; set; }

    public DateTimeOffset? RecordedAt { get; set; }

    public bool IsLocked { get; set; }

    public DateTimeOffset UpdatedAt { get; set; } = DateTimeOffset.UtcNow;

    // Navigation properties
    public virtual Session Session { get; set; } = null!;

    public virtual User Student { get; set; } = null!;

    public virtual User? Recorder { get; set; }
}
