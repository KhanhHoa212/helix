namespace Helix.Application.Features.HopeSchool.Reports;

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

/// <summary>
/// The 20% absence rule (see <see cref="HopeSchoolAttendancePolicy"/>): sessions the student
/// is expected at (held and still scheduled, not cancelled), absences so far, absences
/// allowed, and whether the allowance is exceeded.
/// </summary>
public sealed record AbsenceFigures(
    int ExpectedSessions,
    int Absences,
    int AllowedAbsences,
    bool ExceedsLimit);

public sealed record StudentReportRow(
    long StudentId,
    string FullName,
    AttendanceFigures Attendance,
    AssignmentFigures Assignments,
    AbsenceFigures Absence,
    bool IsHopeStudent = true);

public sealed record ReportScheduleSlot(string DayOfWeek, TimeOnly StartTime, TimeOnly EndTime);

/// <summary>Class facts shared with Hope School alongside the figures.</summary>
public sealed record ClassReportInfo(
    string? MentorName,
    int Capacity,
    int ActiveEnrollments,
    int TotalSessions,
    int HeldSessions,
    IReadOnlyList<ReportScheduleSlot> Schedule);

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
    IReadOnlyList<StudentReportRow> Students,
    ClassReportInfo Info,
    int StudentsOverAbsenceLimit);

/// <summary>One session of the class as seen for one student.</summary>
/// <param name="Attendance">Present, Late, Absent, Excused, NotRecorded (held, nothing recorded) or Upcoming.</param>
public sealed record ReportSessionRow(
    long SessionId,
    DateOnly Date,
    TimeOnly StartTime,
    TimeOnly EndTime,
    string? Title,
    string Attendance,
    string? Note);

/// <summary>
/// One published assignment for one student. Score and feedback appear only when the
/// student may see them too (assignment shows them immediately, or the grade was returned).
/// </summary>
/// <param name="Status">Submitted, Late, Graded, Returned, Missing (deadline passed) or Open.</param>
public sealed record ReportAssignmentRow(
    long AssignmentId,
    string Title,
    DateTimeOffset Deadline,
    decimal MaxScore,
    string Status,
    DateTimeOffset? SubmittedAt,
    decimal? Score,
    string? Feedback);

/// <summary>Everything Hope School may see about one of its students inside one shared class.</summary>
public sealed record ReportStudentDetailDto(
    long ProgramId,
    string ProgramName,
    long ClassId,
    string ClassName,
    string CourseName,
    string ClassStatus,
    DateOnly? ClassStartDate,
    DateOnly? ClassEndDate,
    ClassReportInfo ClassInfo,
    long StudentId,
    string FullName,
    string Email,
    string? Phone,
    string AccountStatus,
    DateTimeOffset EnrolledAt,
    AttendanceFigures Attendance,
    AbsenceFigures Absence,
    AssignmentFigures AssignmentTotals,
    IReadOnlyList<ReportSessionRow> Sessions,
    IReadOnlyList<ReportAssignmentRow> Assignments,
    DateTimeOffset GeneratedAt);

public sealed record ProgramReportDto(
    long ProgramId,
    string ProgramName,
    string ProgramStatus,
    DateOnly? StartDate,
    DateOnly? EndDate,
    string? HopeSchoolLink,
    DateTimeOffset GeneratedAt,
    IReadOnlyList<ClassReportDto> Classes);
