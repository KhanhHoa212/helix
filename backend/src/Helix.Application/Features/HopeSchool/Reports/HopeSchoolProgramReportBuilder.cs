using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.Attendance;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.HopeSchool.Reports;

/// <summary>
/// Builds a program's Hope School figures (class workspace, its Excel export, the per-student
/// detail and the dashboard alerts all use it, so they always show the same numbers). Access is
/// checked by the caller (<see cref="HopeSchoolClassAccess"/>); the data volume is bounded by one program.
/// </summary>
public static class HopeSchoolProgramReportBuilder
{
    /// <param name="onlyClassId">Restricts the report to one class of the program (class workspace, student detail).</param>
    /// <param name="wholeClass">
    /// Includes every student of the class, not only Hope School students (class workspace,
    /// see <see cref="HopeSchoolClassAccess.WholeClassVisible"/>). Rows say which students are Hope's.
    /// </param>
    public static async Task<ProgramReportDto> BuildAsync(
        IApplicationDbContext context, Program program, DateTime utcNow, CancellationToken cancellationToken,
        long? onlyClassId = null, bool wholeClass = false)
    {
        var now = new DateTimeOffset(DateTime.SpecifyKind(utcNow, DateTimeKind.Utc));
        var hopeIds = HopeSchoolStudentScope.StudentIds(context);

        var classes = await context.Classes.AsNoTracking()
            .Where(c => c.Course.ProgramId == program.Id && c.Status != ClassStatus.Archived
                && (onlyClassId == null || c.Id == onlyClassId))
            .OrderBy(c => c.Course.Name).ThenBy(c => c.StartDate).ThenBy(c => c.Name).ThenBy(c => c.Id)
            .Select(c => new
            {
                c.Id,
                c.Name,
                Status = c.Status.ToString(),
                CourseName = c.Course.Name,
                c.StartDate,
                c.EndDate,
                MentorName = c.Mentor != null ? c.Mentor.FullName : null,
                c.Capacity,
                ActiveEnrollments = c.Enrollments.Count(e => e.Status == EnrollmentStatus.Active),
                c.ScheduleSlots,
            })
            .ToListAsync(cancellationToken);
        var classIds = classes.Select(c => c.Id).ToArray();

        // Every enrollment in these classes (of Hope students only, unless the whole class is
        // reported): Active ones form the roster, past ones still decide which earlier sessions
        // the student was expected at.
        var enrollments = await context.Enrollments.AsNoTracking()
            .Where(e => classIds.Contains(e.ClassId) && (wholeClass || hopeIds.Contains(e.StudentId)))
            .ToListAsync(cancellationToken);
        var rosterByClass = enrollments
            .Where(e => e.Status == EnrollmentStatus.Active)
            .GroupBy(e => e.ClassId)
            .ToDictionary(g => g.Key, g => g.Select(e => e.StudentId).Distinct().ToArray());
        var studentIds = rosterByClass.Values.SelectMany(ids => ids).Distinct().ToArray();
        var hopeStudentIds = wholeClass
            ? (await hopeIds.Where(id => studentIds.Contains(id)).ToListAsync(cancellationToken)).ToHashSet()
            : studentIds.ToHashSet();

        var names = await context.Users.AsNoTracking()
            .Where(u => studentIds.Contains(u.Id))
            .Select(u => new { u.Id, u.FullName })
            .ToDictionaryAsync(u => u.Id, u => u.FullName, cancellationToken);

        // All scheduled (non-cancelled) sessions: held ones carry attendance, upcoming ones
        // still count toward the 20% absence allowance.
        var sessions = (await context.Sessions.AsNoTracking()
                .Where(s => classIds.Contains(s.ClassId) && s.Status != SessionStatus.Cancelled)
                .Select(s => new { s.Id, s.ClassId, s.SessionDate, s.StartTime })
                .ToListAsync(cancellationToken))
            .Select(s => new { s.Id, s.ClassId, StartsAt = AttendanceWindow.StartsAt(s.SessionDate, s.StartTime) })
            .ToList();
        var heldSessionIds = sessions.Where(s => s.StartsAt <= now).Select(s => s.Id).ToArray();

        var records = await context.AttendanceRecords.AsNoTracking()
            .Where(r => heldSessionIds.Contains(r.SessionId) && studentIds.Contains(r.StudentId))
            .Select(r => new { r.SessionId, r.StudentId, r.Status })
            .ToListAsync(cancellationToken);
        var recordLookup = records.ToDictionary(r => (r.SessionId, r.StudentId), r => r.Status);

        var assignments = await context.Assignments.AsNoTracking()
            .Where(a => classIds.Contains(a.ClassId) && a.Status != AssignmentStatus.Draft && a.Deadline <= now)
            .Select(a => new { a.Id, a.ClassId, a.Deadline })
            .ToListAsync(cancellationToken);
        var assignmentIds = assignments.Select(a => a.Id).ToArray();

        var submitted = (await context.Submissions.AsNoTracking()
                .Where(s => assignmentIds.Contains(s.AssignmentId) && studentIds.Contains(s.StudentId)
                    && CountedSubmissionStatuses.Contains(s.Status))
                .Select(s => new { s.AssignmentId, s.StudentId })
                .ToListAsync(cancellationToken))
            .Select(s => (s.AssignmentId, s.StudentId))
            .ToHashSet();

        var classReports = new List<ClassReportDto>();
        foreach (var cls in classes)
        {
            if (!rosterByClass.TryGetValue(cls.Id, out var roster) || roster.Length == 0)
                continue; // only classes that hold Hope School students

            var classSessions = sessions.Where(s => s.ClassId == cls.Id).ToList();
            var held = classSessions.Where(s => s.StartsAt <= now).ToList();
            var upcomingCount = classSessions.Count - held.Count;
            var classAssignments = assignments.Where(a => a.ClassId == cls.Id).ToList();
            var rows = new List<StudentReportRow>();

            foreach (var studentId in roster)
            {
                var studentEnrollments = enrollments.Where(e => e.ClassId == cls.Id && e.StudentId == studentId).ToList();

                int present = 0, late = 0, absent = 0, excused = 0, notRecorded = 0, expectedHeld = 0;
                foreach (var session in held)
                {
                    var hasRecord = recordLookup.TryGetValue((session.Id, studentId), out var status);
                    var expected = hasRecord || studentEnrollments.Any(e => AttendanceRoster.Includes(e, session.StartsAt));
                    if (!expected) continue;
                    expectedHeld++;
                    if (!hasRecord) { notRecorded++; continue; }
                    switch (status)
                    {
                        case AttendanceStatus.Present: present++; break;
                        case AttendanceStatus.Late: late++; break;
                        case AttendanceStatus.Absent: absent++; break;
                        case AttendanceStatus.Excused: excused++; break;
                    }
                }

                var joined = studentEnrollments.Min(e => e.EnrolledAt);
                var due = classAssignments.Where(a => a.Deadline >= joined).ToList();
                var done = due.Count(a => submitted.Contains((a.Id, studentId)));

                rows.Add(new StudentReportRow(
                    studentId,
                    names.GetValueOrDefault(studentId, $"#{studentId}"),
                    Attendance(present, late, absent, excused, notRecorded),
                    Assignments(due.Count, done),
                    // The student is on the active roster, so every upcoming session is theirs.
                    HopeSchoolAttendancePolicy.Evaluate(expectedHeld + upcomingCount, absent),
                    hopeStudentIds.Contains(studentId)));
            }

            rows = rows.OrderBy(r => r.FullName).ThenBy(r => r.StudentId).ToList();
            var info = new ClassReportInfo(
                cls.MentorName,
                cls.Capacity,
                cls.ActiveEnrollments,
                classSessions.Count,
                held.Count,
                ReportSchedule.From(cls.ScheduleSlots));
            classReports.Add(new ClassReportDto(
                cls.Id, cls.Name, cls.CourseName, cls.Status, cls.StartDate, cls.EndDate,
                rows.Count(r => r.IsHopeStudent),
                Attendance(
                    rows.Sum(r => r.Attendance.Present), rows.Sum(r => r.Attendance.Late),
                    rows.Sum(r => r.Attendance.Absent), rows.Sum(r => r.Attendance.Excused),
                    rows.Sum(r => r.Attendance.NotRecorded)),
                Assignments(rows.Sum(r => r.Assignments.Due), rows.Sum(r => r.Assignments.Submitted)),
                rows,
                info,
                rows.Count(r => r.Absence.ExceedsLimit)));
        }

        return new ProgramReportDto(
            program.Id, program.Name, program.Status.ToString(), program.StartDate, program.EndDate,
            program.HopeSchoolLink, now, classReports);
    }

    /// <summary>Submission states that count as "submitted" (late and graded ones included).</summary>
    internal static readonly SubmissionStatus[] CountedSubmissionStatuses =
    [
        SubmissionStatus.Submitted, SubmissionStatus.Late, SubmissionStatus.Graded, SubmissionStatus.Returned,
    ];

    private static AttendanceFigures Attendance(int present, int late, int absent, int excused, int notRecorded)
    {
        var counted = present + late + absent;
        return new AttendanceFigures(present, late, absent, excused, notRecorded,
            counted == 0 ? null : Math.Round((decimal)(present + late) / counted, 4));
    }

    private static AssignmentFigures Assignments(int due, int submitted) =>
        new(due, submitted, due == 0 ? null : Math.Round((decimal)submitted / due, 4));
}
