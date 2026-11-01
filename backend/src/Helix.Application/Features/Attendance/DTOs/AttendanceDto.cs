using Helix.Domain.Enums;

namespace Helix.Application.Features.Attendance.DTOs;

public record AttendanceDto(
    long? Id,
    long SessionId,
    long StudentId,
    string StudentName,
    AttendanceStatus? Status,
    string? Note,
    long? RecordedBy,
    DateTimeOffset? RecordedAt,
    bool IsRecorded,
    bool IsLocked,
    DateTimeOffset? UpdatedAt,
    DateTimeOffset? ServerNow = null,
    DateTimeOffset? EditableUntil = null,
    DateTimeOffset? EditableFrom = null)
{
    public string RecordingState { get; init; } = "NotRecorded";
    public string? RecordingSource { get; init; }
}

public record SessionAttendanceSummaryDto(int Expected, int Confirmed, int Present, int Absent, int NeedsReview, int NotRecorded, bool Applicable = true);

public sealed class SessionAttendancePageDto : Helix.Application.Common.Responses.PagedResponse<AttendanceDto>
{
    public SessionAttendanceSummaryDto Summary { get; init; } = new(0, 0, 0, 0, 0, 0);
}
