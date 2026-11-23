using Helix.Domain.Enums;

namespace Helix.Application.Features.Attendance.DTOs;

// IsLocked is effective editability for the requesting role, combining any persisted
// record lock with cancellation/session time rules. It is not the raw database column.
public record AttendanceDto(
    long? Id,
    long SessionId,
    long StudentId,
    string StudentName,
    AttendanceStatus Status,
    string? Note,
    long? RecordedBy,
    DateTimeOffset? RecordedAt,
    bool IsRecorded,
    bool IsLocked,
    DateTimeOffset? UpdatedAt,
    DateTimeOffset? ServerNow = null,
    DateTimeOffset? EditableUntil = null,
    DateTimeOffset? EditableFrom = null);
