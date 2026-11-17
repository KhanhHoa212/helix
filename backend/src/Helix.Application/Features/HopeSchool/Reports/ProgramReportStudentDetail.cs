using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Attendance;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.HopeSchool.Reports;

/// <summary>
/// One student inside one class: every lesson with its attendance and every published
/// assignment with its result. Data from the student's other classes is never included; the
/// totals come from the report builder so the detail always matches the class figures.
/// </summary>
public static class ReportStudentDetailBuilder
{
    private const int MaxRows = 300; // bounded child lists of one class

    public static async Task<ReportStudentDetailDto> BuildAsync(
        IApplicationDbContext context, Program program, long classId, long studentId, DateTime utcNow,
        bool wholeClass, CancellationToken cancellationToken)
    {
        var request = new StudentInClass(classId, studentId);
        var report = await HopeSchoolProgramReportBuilder.BuildAsync(
            context, program, utcNow, cancellationToken, classId, wholeClass);

        // Missing class, class of another program, student outside the reported roster or not in
        // the class all look the same to the caller.
        var cls = report.Classes.SingleOrDefault(c => c.ClassId == request.ClassId);
        var row = cls?.Students.SingleOrDefault(s => s.StudentId == request.StudentId);
        if (cls is null || row is null)
            throw new NotFoundException("ReportStudent", request.StudentId, "HOPE_REPORT_STUDENT_NOT_FOUND");

        var student = await context.Users.AsNoTracking()
            .Where(u => u.Id == request.StudentId)
            .Select(u => new { u.Email, u.Phone, Status = u.Status.ToString() })
            .SingleAsync(cancellationToken);

        var enrollments = await context.Enrollments.AsNoTracking()
            .Where(e => e.ClassId == request.ClassId && e.StudentId == request.StudentId)
            .ToListAsync(cancellationToken);
        var enrolledAt = enrollments
            .Where(e => e.Status == EnrollmentStatus.Active)
            .Select(e => e.EnrolledAt)
            .DefaultIfEmpty(enrollments.Min(e => e.EnrolledAt))
            .Min();
        var joined = enrollments.Min(e => e.EnrolledAt);
        var now = report.GeneratedAt;

        var sessions = await LoadSessionsAsync(context, request, enrollments, now, cancellationToken);
        var assignments = await LoadAssignmentsAsync(context, request, joined, now, cancellationToken);

        return new ReportStudentDetailDto(
            program.Id, program.Name,
            cls.ClassId, cls.ClassName, cls.CourseName, cls.Status, cls.StartDate, cls.EndDate, cls.Info,
            request.StudentId, row.FullName, student.Email, student.Phone, student.Status, enrolledAt,
            row.Attendance, row.Absence, row.Assignments,
            sessions, assignments, now);
    }

    private static async Task<IReadOnlyList<ReportSessionRow>> LoadSessionsAsync(
        IApplicationDbContext context,
        StudentInClass request, List<Enrollment> enrollments, DateTimeOffset now,
        CancellationToken cancellationToken)
    {
        var sessions = await context.Sessions.AsNoTracking()
            .Where(s => s.ClassId == request.ClassId && s.Status != SessionStatus.Cancelled)
            .OrderBy(s => s.SessionDate).ThenBy(s => s.StartTime).ThenBy(s => s.Id)
            .Take(MaxRows)
            .Select(s => new { s.Id, s.SessionDate, s.StartTime, s.EndTime, s.Title })
            .ToListAsync(cancellationToken);
        var sessionIds = sessions.Select(s => s.Id).ToArray();
        var records = await context.AttendanceRecords.AsNoTracking()
            .Where(r => sessionIds.Contains(r.SessionId) && r.StudentId == request.StudentId)
            .Select(r => new { r.SessionId, r.Status, r.Note })
            .ToListAsync(cancellationToken);
        var recordBySession = records.ToDictionary(r => r.SessionId);

        var rows = new List<ReportSessionRow>();
        foreach (var s in sessions)
        {
            var startsAt = AttendanceWindow.StartsAt(s.SessionDate, s.StartTime);
            recordBySession.TryGetValue(s.Id, out var record);
            string attendance;
            if (startsAt > now)
                attendance = "Upcoming";
            else if (record is not null)
                attendance = record.Status.ToString();
            else if (enrollments.Any(e => AttendanceRoster.Includes(e, startsAt)))
                attendance = "NotRecorded";
            else
                continue; // held before the student joined: not theirs (same rule as the report)

            rows.Add(new ReportSessionRow(
                s.Id, s.SessionDate, s.StartTime, s.EndTime, s.Title, attendance,
                startsAt > now ? null : record?.Note));
        }
        return rows;
    }

    private static async Task<IReadOnlyList<ReportAssignmentRow>> LoadAssignmentsAsync(
        IApplicationDbContext context,
        StudentInClass request, DateTimeOffset joined, DateTimeOffset now,
        CancellationToken cancellationToken)
    {
        var assignments = await context.Assignments.AsNoTracking()
            .Where(a => a.ClassId == request.ClassId && a.Status != AssignmentStatus.Draft)
            .OrderBy(a => a.Deadline).ThenBy(a => a.Id)
            .Take(MaxRows)
            .Select(a => new
            {
                a.Id, a.Title, a.Deadline, a.MaxScore, a.ShowScoreImmediately, a.ShowFeedbackImmediately,
            })
            .ToListAsync(cancellationToken);
        var assignmentIds = assignments.Select(a => a.Id).ToArray();

        var submissions = await context.Submissions.AsNoTracking()
            .Where(s => assignmentIds.Contains(s.AssignmentId) && s.StudentId == request.StudentId)
            .Select(s => new
            {
                s.AssignmentId,
                s.AttemptNumber,
                s.Status,
                s.SubmittedAt,
                Grade = s.Grades.Where(g => g.IsCurrent)
                    .Select(g => new { g.Score, g.Feedback })
                    .FirstOrDefault(),
            })
            .ToListAsync(cancellationToken);

        var rows = new List<ReportAssignmentRow>();
        foreach (var a in assignments)
        {
            // Latest attempt that counts as submitted; otherwise the latest attempt at all.
            var attempts = submissions.Where(s => s.AssignmentId == a.Id)
                .OrderByDescending(s => s.AttemptNumber).ToList();
            var latest = attempts.FirstOrDefault(s =>
                    HopeSchoolProgramReportBuilder.CountedSubmissionStatuses.Contains(s.Status))
                ?? attempts.FirstOrDefault();
            var counted = latest is not null
                && HopeSchoolProgramReportBuilder.CountedSubmissionStatuses.Contains(latest.Status);

            // Assignments that closed before the student joined are not theirs (same rule as the report).
            if (!counted && a.Deadline < joined)
                continue;

            var status = counted
                ? latest!.Status.ToString()
                : a.Deadline <= now ? "Missing" : "Open";
            var returned = latest?.Status == SubmissionStatus.Returned;
            var grade = counted ? latest!.Grade : null;

            rows.Add(new ReportAssignmentRow(
                a.Id, a.Title, a.Deadline, a.MaxScore, status,
                counted ? latest!.SubmittedAt : null,
                grade is not null && (a.ShowScoreImmediately || returned) ? grade.Score : null,
                grade is not null && (a.ShowFeedbackImmediately || returned) && !string.IsNullOrWhiteSpace(grade.Feedback)
                    ? grade.Feedback
                    : null));
        }
        return rows;
    }

    private sealed record StudentInClass(long ClassId, long StudentId);
}
