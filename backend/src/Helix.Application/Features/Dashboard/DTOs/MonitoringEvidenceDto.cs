using Helix.Application.Common.Responses;
namespace Helix.Application.Features.Dashboard.DTOs;

public record MonitoringAttendanceRowDto(long SessionId, long StudentId, string StudentName, string? Title,
    DateOnly Date, TimeOnly StartTime, TimeOnly EndTime, string? Status, bool LegacyRecord, DateTimeOffset? RecordedAt, long? RecordedById = null, string? RecorderName = null, string RecordingSource = "Missing")
{ public long ClassId { get; init; } public string ClassName { get; init; } = ""; }
public record MonitoringAssignmentRowDto(long AssignmentId, long StudentId, string StudentName, string Title,
    DateTimeOffset Deadline, long? SubmissionId, DateTimeOffset? SubmittedAt, string Status, decimal? ReturnedScorePercent, string? ReturnedFeedback)
{ public long ClassId { get; init; } public string ClassName { get; init; } = ""; }
public record MonitoringEvidenceDto(MonitoringContextDto Context, AttendanceCountsDto Attendance, AssignmentCountsDto Assignments,
    PagedResponse<MonitoringAttendanceRowDto>? AttendanceRows, PagedResponse<MonitoringAssignmentRowDto>? AssignmentRows)
{
    public decimal? PublishedMeanPercent { get; init; }
    public int PublishedResults { get; init; }
    public int LowResults { get; init; }
    public int CumulativeAbsences { get; init; }
    public int? AbsenceLimit { get; init; }
}
