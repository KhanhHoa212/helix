namespace Helix.Application.Features.HopeSchool.Reports;

/// <summary>Whether a program's report is shared with Hope School (coordinator switch).</summary>
public sealed record ProgramReportSharingDto(long ProgramId, string ProgramName, string ProgramStatus, bool Shared);

/// <summary>A program whose report Hope School may open.</summary>
public sealed record SharedProgramReportDto(
    long ProgramId,
    string Name,
    string Status,
    DateOnly? StartDate,
    DateOnly? EndDate,
    string? HopeSchoolLink,
    int ClassesWithHopeStudents,
    int HopeStudents);

/// <summary>
/// Attendance counts over sessions that have started (not cancelled) while the student was
/// enrolled. Rate = (Present + Late) / (Present + Late + Absent); Excused and not-yet-recorded
/// sessions do not count against the student. Null when nothing has been recorded yet.
/// </summary>
public sealed record AttendanceFigures(
    int Present,
    int Late,
    int Absent,
    int Excused,
    int NotRecorded,
    decimal? Rate);

/// <summary>
/// Published assignments whose deadline has passed since the student joined the class,
/// and how many of them the student submitted (late or graded submissions count).
/// </summary>
public sealed record AssignmentFigures(int Due, int Submitted, decimal? CompletionRate);

public sealed record StudentReportRow(
    long StudentId,
    string FullName,
    AttendanceFigures Attendance,
    AssignmentFigures Assignments);

public sealed record ClassReportDto(
    long ClassId,
    string ClassName,
    string CourseName,
    string Status,
    DateOnly? StartDate,
    DateOnly? EndDate,
    int HopeStudents,
    AttendanceFigures Attendance,
    AssignmentFigures Assignments,
    IReadOnlyList<StudentReportRow> Students);

public sealed record ProgramReportDto(
    long ProgramId,
    string ProgramName,
    string ProgramStatus,
    DateOnly? StartDate,
    DateOnly? EndDate,
    string? HopeSchoolLink,
    bool Shared,
    DateTimeOffset GeneratedAt,
    IReadOnlyList<ClassReportDto> Classes);
