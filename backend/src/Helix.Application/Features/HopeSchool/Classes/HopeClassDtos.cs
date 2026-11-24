using Helix.Application.Features.HopeSchool.Reports;

namespace Helix.Application.Features.HopeSchool.Classes;

public sealed record HopeNextSessionDto(long SessionId, DateOnly Date, TimeOnly StartTime, TimeOnly EndTime);

/// <summary>One class in the Hope School class list.</summary>
public sealed record HopeClassCardDto(
    long ClassId,
    string ClassName,
    string Status,
    long CourseId,
    string CourseName,
    long ProgramId,
    string ProgramName,
    DateOnly? StartDate,
    DateOnly? EndDate,
    string? MentorName,
    int HopeStudents,
    int ActiveEnrollments,
    int Capacity,
    int HeldSessions,
    int TotalSessions,
    IReadOnlyList<ReportScheduleSlot> Schedule,
    HopeNextSessionDto? NextSession);

/// <summary>
/// One lesson slot of the class. <paramref name="Status"/> is Scheduled, InProgress, Completed
/// (marked done by the mentor or already over) or Cancelled.
/// </summary>
public sealed record HopeSessionSlotDto(
    long SessionId,
    int Number,
    DateOnly Date,
    TimeOnly StartTime,
    TimeOnly EndTime,
    string? Title,
    string Status);

/// <summary>Class workspace header, slot list and the class figures (20% rule included).</summary>
public sealed record HopeClassDetailDto(
    HopeClassCardDto Class,
    ClassReportDto Report,
    IReadOnlyList<HopeSessionSlotDto> Sessions,
    DateTimeOffset GeneratedAt);

/// <param name="Attendance">Present, Late, Absent, Excused, NotRecorded or Upcoming.</param>
public sealed record HopeSessionAttendanceRowDto(
    long StudentId,
    string FullName,
    string Email,
    string Attendance,
    string? Note);

/// <param name="Status">Submitted, Late, Graded, Returned, Missing or Open.</param>
public sealed record HopeAssignmentResultDto(
    long StudentId,
    string FullName,
    string Status,
    DateTimeOffset? SubmittedAt,
    decimal? Score,
    string? Feedback);

/// <param name="Kind">Exercise (auto-marked from a worksheet) or Submission (file/text answer).</param>
public sealed record HopeSessionAssignmentDto(
    long AssignmentId,
    string Title,
    string Kind,
    DateTimeOffset Deadline,
    decimal MaxScore,
    int SubmittedCount,
    IReadOnlyList<HopeAssignmentResultDto> Results);

/// <param name="Scope">Session (attached to this lesson) or Class (shared by the whole class).</param>
public sealed record HopeMaterialDto(
    long MaterialId,
    string Title,
    string FileType,
    long? FileSize,
    DateTimeOffset UploadedAt,
    string Scope,
    bool IsPostSession);

/// <summary>
/// Read-only view of one lesson. <see cref="MeetingLink"/> follows BR-18 (visible from 15 minutes
/// before the start); <see cref="HasMeetingLink"/> tells the UI a link exists but is not open yet.
/// </summary>
public sealed record HopeSessionDetailDto(
    long SessionId,
    long ClassId,
    int Number,
    DateOnly Date,
    TimeOnly StartTime,
    TimeOnly EndTime,
    string? Title,
    string Status,
    string? MentorName,
    string? Notes,
    string? RecordingLink,
    string? MeetingLink,
    bool HasMeetingLink,
    IReadOnlyList<HopeSessionAttendanceRowDto> Attendance,
    IReadOnlyList<HopeSessionAssignmentDto> Assignments,
    IReadOnlyList<HopeMaterialDto> Materials);

/// <summary>
/// A material of the class: attached to a lesson (SessionId set, one row per lesson link) or
/// shared by the whole class (no lesson). Same values as <see cref="HopeMaterialDto"/>.
/// </summary>
public sealed record HopeClassMaterialDto(
    long MaterialId,
    string Title,
    string FileType,
    long? FileSize,
    DateTimeOffset UploadedAt,
    string Scope,
    bool IsPostSession,
    long? SessionId,
    int? SessionNumber,
    DateOnly? SessionDate);

/// <param name="Kind">Exercise or Submission.</param>
/// <param name="StudentCount">Students the representative sees in the class: the denominator of SubmittedCount.</param>
public sealed record HopeClassAssignmentDto(
    long AssignmentId,
    string Title,
    string Kind,
    DateTimeOffset Deadline,
    decimal MaxScore,
    long? SessionId,
    int? SessionNumber,
    int SubmittedCount,
    int StudentCount,
    IReadOnlyList<HopeAssignmentResultDto> Results);
