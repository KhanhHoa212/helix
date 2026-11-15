using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.Attendance;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.HopeSchool.Reports;

/// <summary>
/// Builds one program's Hope School report (used by the report view and its Excel export,
/// so both always show the same numbers). Only Hope School students' current classes are
/// reported; the data volume is bounded by one program.
/// </summary>
public static class HopeSchoolProgramReportBuilder
{
    /// <summary>
    /// Representatives may open only shared, Active or Completed programs. Coordinators and
    /// admins may preview any non-draft program before sharing it.
    /// </summary>
    public static async Task<Program> LoadVisibleProgramAsync(
        IApplicationDbContext context, AuthenticatedActor actor, long programId, CancellationToken cancellationToken)
    {
        if (actor.Role != UserRole.HopeSchoolRepresentative
            && actor.Role != UserRole.Coordinator
            && actor.Role != UserRole.Admin)
        {
            throw new ForbiddenAccessException("Only Hope School Representatives, Coordinators, or Admins can view Hope School reports.", "HOPE_WORKSPACE_FORBIDDEN");
        }

        var program = await context.Programs.AsNoTracking()
            .FirstOrDefaultAsync(p => p.Id == programId, cancellationToken);
        var publishedOrDone = program is not null
            && (program.Status == ProgramStatus.Active || program.Status == ProgramStatus.Completed);
        var visible = actor.Role == UserRole.HopeSchoolRepresentative
            ? publishedOrDone && program!.ShareReportWithHopeSchool
            : publishedOrDone;

        // Hidden and missing programs look the same to the caller.
        if (!visible)
            throw new NotFoundException(nameof(Program), programId, "HOPE_REPORT_NOT_FOUND");
        return program!;
    }

    public static async Task<ProgramReportDto> BuildAsync(
        IApplicationDbContext context, Program program, DateTime utcNow, CancellationToken cancellationToken)
    {
        var now = new DateTimeOffset(DateTime.SpecifyKind(utcNow, DateTimeKind.Utc));
        var hopeIds = HopeSchoolStudentScope.StudentIds(context);

        var classes = await context.Classes.AsNoTracking()
            .Where(c => c.Course.ProgramId == program.Id && c.Status != ClassStatus.Archived)
            .OrderBy(c => c.Course.Name).ThenBy(c => c.StartDate).ThenBy(c => c.Name).ThenBy(c => c.Id)
            .Select(c => new { c.Id, c.Name, Status = c.Status.ToString(), CourseName = c.Course.Name, c.StartDate, c.EndDate })
            .ToListAsync(cancellationToken);
        var classIds = classes.Select(c => c.Id).ToArray();

        // Every enrollment of Hope students in these classes: Active ones form the roster,
        // past ones still decide which earlier sessions the student was expected at.
        var enrollments = await context.Enrollments.AsNoTracking()
            .Where(e => classIds.Contains(e.ClassId) && hopeIds.Contains(e.StudentId))
            .ToListAsync(cancellationToken);
        var rosterByClass = enrollments
            .Where(e => e.Status == EnrollmentStatus.Active)
            .GroupBy(e => e.ClassId)
            .ToDictionary(g => g.Key, g => g.Select(e => e.StudentId).Distinct().ToArray());
        var studentIds = rosterByClass.Values.SelectMany(ids => ids).Distinct().ToArray();

        var names = await context.Users.AsNoTracking()
            .Where(u => studentIds.Contains(u.Id))
            .Select(u => new { u.Id, u.FullName })
            .ToDictionaryAsync(u => u.Id, u => u.FullName, cancellationToken);

        var sessions = (await context.Sessions.AsNoTracking()
                .Where(s => classIds.Contains(s.ClassId) && s.Status != SessionStatus.Cancelled)
                .Select(s => new { s.Id, s.ClassId, s.SessionDate, s.StartTime })
                .ToListAsync(cancellationToken))
            .Select(s => new { s.Id, s.ClassId, StartsAt = AttendanceWindow.StartsAt(s.SessionDate, s.StartTime) })
            .Where(s => s.StartsAt <= now)
            .ToList();
        var sessionIds = sessions.Select(s => s.Id).ToArray();

        var records = await context.AttendanceRecords.AsNoTracking()
            .Where(r => sessionIds.Contains(r.SessionId) && studentIds.Contains(r.StudentId))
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
                    && (s.Status == SubmissionStatus.Submitted || s.Status == SubmissionStatus.Late
                        || s.Status == SubmissionStatus.Graded || s.Status == SubmissionStatus.Returned))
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
            var classAssignments = assignments.Where(a => a.ClassId == cls.Id).ToList();
            var rows = new List<StudentReportRow>();

            foreach (var studentId in roster)
            {
                var studentEnrollments = enrollments.Where(e => e.ClassId == cls.Id && e.StudentId == studentId).ToList();

                int present = 0, late = 0, absent = 0, excused = 0, notRecorded = 0;
                foreach (var session in classSessions)
                {
                    var hasRecord = recordLookup.TryGetValue((session.Id, studentId), out var status);
                    var expected = hasRecord || studentEnrollments.Any(e => AttendanceRoster.Includes(e, session.StartsAt));
                    if (!expected) continue;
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
                    Assignments(due.Count, done)));
            }

            rows = rows.OrderBy(r => r.FullName).ThenBy(r => r.StudentId).ToList();
            classReports.Add(new ClassReportDto(
                cls.Id, cls.Name, cls.CourseName, cls.Status, cls.StartDate, cls.EndDate, rows.Count,
                Attendance(
                    rows.Sum(r => r.Attendance.Present), rows.Sum(r => r.Attendance.Late),
                    rows.Sum(r => r.Attendance.Absent), rows.Sum(r => r.Attendance.Excused),
                    rows.Sum(r => r.Attendance.NotRecorded)),
                Assignments(rows.Sum(r => r.Assignments.Due), rows.Sum(r => r.Assignments.Submitted)),
                rows));
        }

        return new ProgramReportDto(
            program.Id, program.Name, program.Status.ToString(), program.StartDate, program.EndDate,
            program.HopeSchoolLink, program.ShareReportWithHopeSchool, now, classReports);
    }

    private static AttendanceFigures Attendance(int present, int late, int absent, int excused, int notRecorded)
    {
        var counted = present + late + absent;
        return new AttendanceFigures(present, late, absent, excused, notRecorded,
            counted == 0 ? null : Math.Round((decimal)(present + late) / counted, 4));
    }

    private static AssignmentFigures Assignments(int due, int submitted) =>
        new(due, submitted, due == 0 ? null : Math.Round((decimal)submitted / due, 4));
}
