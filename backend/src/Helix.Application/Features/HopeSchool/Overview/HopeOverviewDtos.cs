using Helix.Application.Features.HopeSchool.Reports;

namespace Helix.Application.Features.HopeSchool.Overview;

/// <summary>A lesson of a visible class for the dashboard schedule widget.</summary>
public sealed record HopeTodaySessionDto(
    long SessionId,
    long ClassId,
    string ClassName,
    string CourseName,
    string? MentorName,
    DateOnly Date,
    TimeOnly StartTime,
    TimeOnly EndTime,
    string? Title,
    string Status,
    string? MeetingLink,
    bool HasMeetingLink,
    int HopeStudents);

/// <summary>Today's lessons, or the next upcoming ones when nothing is scheduled today.</summary>
public sealed record HopeTodayDto(bool IsToday, IReadOnlyList<HopeTodaySessionDto> Sessions);

public sealed record HopeAttentionItemDto(
    long StudentId,
    string FullName,
    long ClassId,
    string ClassName,
    AbsenceFigures Absence,
    AssignmentFigures Assignments);

/// <summary>Hope students over the 20% absence allowance, most urgent first (bounded list).</summary>
public sealed record HopeAttentionDto(int Total, IReadOnlyList<HopeAttentionItemDto> Items);

/// <param name="Attendance">Present, Late, Absent, Excused or NotRecorded.</param>
public sealed record HopeAttendanceLogRowDto(
    long SessionId,
    DateOnly Date,
    TimeOnly StartTime,
    TimeOnly EndTime,
    string? Title,
    string Attendance,
    string? Note);

/// <summary>
/// One class of a Hope student: its own attendance rate, the 20% absence rule (current classes
/// only) and every held lesson, newest first.
/// </summary>
public sealed record HopeClassAttendanceDto(
    long ClassId,
    string ClassName,
    string CourseName,
    string ProgramName,
    bool IsCurrent,
    AttendanceFigures Summary,
    AbsenceFigures? Absence,
    IReadOnlyList<HopeAttendanceLogRowDto> Rows,
    bool Truncated);

/// <summary>Attendance of a Hope student, class by class (current classes first).</summary>
public sealed record HopeStudentAttendanceDto(IReadOnlyList<HopeClassAttendanceDto> Classes);

/// <param name="Status">Submitted, Late, Graded, Returned, Missing or Open (submitted before the deadline is not due yet).</param>
public sealed record HopeGradebookRowDto(
    long AssignmentId,
    string Title,
    DateTimeOffset Deadline,
    decimal MaxScore,
    string Status,
    DateTimeOffset? SubmittedAt,
    decimal? Score,
    string? Feedback);

/// <summary>One class of a Hope student: completion over due assignments and each result.</summary>
public sealed record HopeClassGradebookDto(
    long ClassId,
    string ClassName,
    string CourseName,
    string ProgramName,
    bool IsCurrent,
    AssignmentFigures Totals,
    IReadOnlyList<HopeGradebookRowDto> Assignments,
    bool Truncated);

public sealed record HopePlacementResultDto(
    long AttemptId,
    string AssessmentTitle,
    decimal TotalScore,
    decimal MaxScore,
    decimal Percent,
    string SuggestedLevel,
    string CefrLevel,
    DateTimeOffset TakenAt);

/// <summary>Results class by class (as the student may see them) and placement test results.</summary>
public sealed record HopeStudentGradebookDto(
    IReadOnlyList<HopeClassGradebookDto> Classes,
    IReadOnlyList<HopePlacementResultDto> Placements);
