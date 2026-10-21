using Helix.Application.Contracts.Persistence;
using Helix.Domain.Enums;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Dashboard;

// Read-only evidence. Nothing here writes attendance, assignment status or risk labels.
internal static class LearningMonitoringQueries
{
    public const string EligibilityNote = "Eligibility uses retained enrollment intervals at the assignment deadline/session start. Joining after a deadline does not create a missing assignment. Re-enrollment overwrites the original interval; older missing opportunities cannot be reconstructed. Published/PastDue/Closed are current states, not historical publication snapshots.";

    internal class AttendanceObservation
    {
        public long ClassId { get; init; }
        public long StudentId { get; init; }
        public DateOnly Date { get; init; }
        public AttendanceStatus? Status { get; init; }
        public bool HasLegacyRecord { get; init; }
    }
    internal class AssignmentObservation
    {
        public long ClassId { get; init; }
        public long StudentId { get; init; }
        public DateOnly Date { get; init; }
        public bool Missing { get; init; }
        public bool AwaitingGrade { get; init; }
        public bool Unreleased { get; init; }
        public bool Returned { get; init; }
        public DateTimeOffset Deadline { get; init; }
        public decimal? ReturnedScorePercent { get; init; }
    }

    public static IQueryable<AttendanceObservation> Attendance(IApplicationDbContext db, MonitoringScope scope,
        DateOnly from, DateOnly to, TimeOnly localTime)
        => Attendance(db, MonitoringQueries.Classes(db, scope).Select(c => c.Id), from, to, localTime);

    public static IQueryable<AttendanceObservation> Attendance(IApplicationDbContext db, IQueryable<long> classIds,
        DateOnly from, DateOnly to, TimeOnly localTime)
    {
        // Only ended, non-cancelled sessions. Stored Upcoming may include past sessions.
        var sessions = db.Sessions.AsNoTracking().Where(s => classIds.Contains(s.ClassId)
            && s.Status != SessionStatus.Cancelled && s.SessionDate >= from
            && (s.SessionDate < to || s.SessionDate == to && s.EndTime <= localTime));
        // DateTimeOffset.DateTime is translated by Npgsql to a UTC wall-clock timestamp.
        // +07 matches HELIX's Vietnam-local date/time fields, without server-local timezone dependence.
        var eligible = (from s in sessions
                        from e in db.Enrollments.AsNoTracking()
                        where e.ClassId == s.ClassId
                            && e.EnrolledAt.DateTime.AddHours(7) <= s.SessionDate.ToDateTime(s.StartTime)
                            && (e.UnenrolledAt != null
                                ? e.UnenrolledAt.Value.DateTime.AddHours(7) > s.SessionDate.ToDateTime(s.StartTime)
                                : e.Status == EnrollmentStatus.Active)
                        select new { SessionId = s.Id, e.StudentId }).Distinct();
        // Preserve recorded historical evidence if enrollment was later overwritten/re-enrolled.
        var stored = from r in db.AttendanceRecords.AsNoTracking()
                     join s in sessions on r.SessionId equals s.Id
                     select new { SessionId = s.Id, r.StudentId };
        var opportunities = eligible.Union(stored);
        return from pair in opportunities
               join s in sessions on pair.SessionId equals s.Id
               join r in db.AttendanceRecords.AsNoTracking()
                   on new { pair.SessionId, pair.StudentId } equals new { r.SessionId, r.StudentId } into records
               from r in records.DefaultIfEmpty()
               select new AttendanceObservation { ClassId = s.ClassId, StudentId = pair.StudentId, Date = s.SessionDate,
                   Status = r != null && r.RecordedAt != null && r.RecordedBy != null ? (AttendanceStatus?)r.Status : null,
                   HasLegacyRecord = r != null && (r.RecordedAt == null || r.RecordedBy == null) };
    }

    public static IQueryable<AssignmentObservation> Assignments(IApplicationDbContext db, MonitoringScope scope,
        DateTimeOffset from, DateTimeOffset now)
        => Assignments(db, MonitoringQueries.Classes(db, scope).Select(c => c.Id), from, now);

    public static IQueryable<AssignmentObservation> Assignments(IApplicationDbContext db, IQueryable<long> classIds,
        DateTimeOffset from, DateTimeOffset now)
    {
        var assignments = db.Assignments.AsNoTracking().Where(a => classIds.Contains(a.ClassId)
            && a.Status != AssignmentStatus.Draft && a.Deadline >= from && a.Deadline <= now);
        var eligible = (from a in assignments
                        from e in db.Enrollments.AsNoTracking()
                        where e.ClassId == a.ClassId && e.EnrolledAt <= a.Deadline
                            && (e.UnenrolledAt != null ? e.UnenrolledAt > a.Deadline : e.Status == EnrollmentStatus.Active)
                        select new { AssignmentId = a.Id, e.StudentId }).Distinct();
        // Withdrawn/draft rows are not submissions; latest valid submitted attempt wins.
        var valid = db.Submissions.AsNoTracking().Where(s => s.SubmittedAt != null && s.Status != SubmissionStatus.NotSubmitted);
        var latest = valid.Where(s => !valid.Any(other => other.AssignmentId == s.AssignmentId
            && other.StudentId == s.StudentId && (other.AttemptNumber > s.AttemptNumber
                || other.AttemptNumber == s.AttemptNumber && other.Id > s.Id)));
        return from pair in eligible
               join a in assignments on pair.AssignmentId equals a.Id
               join s in latest on new { pair.AssignmentId, pair.StudentId } equals new { s.AssignmentId, s.StudentId } into submissions
               from s in submissions.DefaultIfEmpty()
               join g in db.Grades.AsNoTracking().Where(g => g.IsCurrent) on (s == null ? (long?)null : s.Id) equals (long?)g.SubmissionId into grades
               from g in grades.DefaultIfEmpty()
               select new AssignmentObservation { ClassId = a.ClassId, StudentId = pair.StudentId,
                   Date = DateOnly.FromDateTime(a.Deadline.DateTime.AddHours(7)), Missing = s == null,
                   AwaitingGrade = s != null && g == null, Unreleased = s != null && g != null && s.Status != SubmissionStatus.Returned,
                   Returned = s != null && g != null && s.Status == SubmissionStatus.Returned,
                   Deadline = a.Deadline,
                   ReturnedScorePercent = s != null && g != null && s.Status == SubmissionStatus.Returned && a.MaxScore > 0
                       ? (decimal?)(g.Score / a.MaxScore * 100m) : null };
    }
}
