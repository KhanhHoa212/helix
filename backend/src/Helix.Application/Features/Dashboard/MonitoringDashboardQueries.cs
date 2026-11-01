using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.Dashboard.DTOs;
using Helix.Domain.Enums;
using Microsoft.EntityFrameworkCore;
namespace Helix.Application.Features.Dashboard;

internal static class MonitoringDashboardQueries
{
    internal const decimal LowScorePercent = 50m;
    internal const int MinimumLowResults = 2;
    internal static bool IsLowScore(decimal? percent) => percent.HasValue && percent.Value < LowScorePercent;
    internal static bool NeedsScoreReview(int lowResults) => lowResults >= MinimumLowResults;
    internal sealed class Pair
    {
        public long ClassId { get; init; }
        public long StudentId { get; init; }
        public int Missing { get; init; }
        public int Low { get; init; }
        public int Samples { get; init; }
        public decimal ScoreSum { get; init; }
        public int Evidence { get; init; }
    }
    private static IQueryable<long> ClassIds(IApplicationDbContext db, MonitoringScope scope, MonitoringPeriod period)
    {
        var ids = MonitoringQueries.Classes(db,scope).Select(c=>c.Id);
        var a = LearningMonitoringQueries.Attendance(db,scope,period.From,period.To,period.EndLocalTime);
        var w = LearningMonitoringQueries.Assignments(db,scope,period.FromUtc,period.UntilUtc);
        return scope.Problem switch
        {
            "Absent" => ids.Where(id=>a.Any(r=>r.ClassId==id && r.Status==AttendanceStatus.Absent)),
            "Unrecorded" => ids.Where(id=>a.Any(r=>r.ClassId==id && r.Status==null)),
            "MissingWork" => ids.Where(id=>w.Any(r=>r.ClassId==id && r.Missing)),
            _ => ids
        };
    }
    internal static IQueryable<Pair> Pairs(IApplicationDbContext db, MonitoringScope scope, MonitoringPeriod period)
    {
        var ids = ClassIds(db, scope, period);
        var enrollments = db.Enrollments.AsNoTracking().Where(e => ids.Contains(e.ClassId) && e.Status == EnrollmentStatus.Active
            && (!scope.StudentId.HasValue || e.StudentId == scope.StudentId));
        if (scope.AudienceStudents != null) { var allowed = scope.AudienceStudents; enrollments = enrollments.Where(e => allowed.Contains(e.StudentId)); }
        return LearningMonitoringQueries.Attendance(db, scope, period.From, period.To, period.EndLocalTime)
            .Select(a => new { a.ClassId, a.StudentId, Missing = 0, Low = 0, Samples = 0, ScoreSum = 0m, Evidence = 1 })
            .Concat(LearningMonitoringQueries.Assignments(db, scope, period.FromUtc, period.UntilUtc).Select(a => new
            { a.ClassId, a.StudentId, Missing = a.Missing ? 1 : 0, Low = a.ReturnedScorePercent < LowScorePercent ? 1 : 0,
                Samples = a.ReturnedScorePercent != null ? 1 : 0, ScoreSum = a.ReturnedScorePercent ?? 0m, Evidence = 1 }))
            .Concat(enrollments.Select(e => new { e.ClassId, e.StudentId, Missing = 0, Low = 0, Samples = 0, ScoreSum = 0m, Evidence = 0 }))
            .GroupBy(r => new { r.ClassId, r.StudentId }).Select(g => new Pair
            { ClassId = g.Key.ClassId, StudentId = g.Key.StudentId, Missing = g.Sum(r => r.Missing), Low = g.Sum(r => r.Low),
                Samples = g.Sum(r => r.Samples), ScoreSum = g.Sum(r => r.ScoreSum), Evidence = g.Sum(r => r.Evidence) }).Where(p => ids.Contains(p.ClassId));
    }
    internal static IQueryable<Pair> AttentionPairs(IApplicationDbContext db, MonitoringScope scope, MonitoringPeriod period)
    {
        var cumulative = LearningMonitoringQueries.Attendance(db, scope, new DateOnly(1900,1,1), period.To, period.EndLocalTime).Where(a => a.Status == AttendanceStatus.Absent);
        return Pairs(db, scope, period).Where(p => p.Missing > 0 || p.Low >= MinimumLowResults ||
            db.CourseAttendancePolicies.Any(policy => policy.MaxAbsences != null &&
                db.Classes.Any(c => c.Id == p.ClassId && c.CourseId == policy.CourseId) &&
                cumulative.Count(a => a.ClassId == p.ClassId && a.StudentId == p.StudentId) > 0 &&
                cumulative.Count(a => a.ClassId == p.ClassId && a.StudentId == p.StudentId) >= policy.MaxAbsences));
    }
    internal static async Task<MonitoringDashboardDto> Read(IApplicationDbContext db, MonitoringScope scope, MonitoringPeriod period,
        long[] visibleClasses, CancellationToken ct, int attentionLimit = 5, int attentionPage = 1, string? attentionReason = null)
    {
        var pairs = Pairs(db, scope, period);
        var grade = await pairs.GroupBy(_ => 1).Select(g => new { Sum = g.Sum(r => r.ScoreSum), Samples = g.Sum(r => r.Samples) }).SingleOrDefaultAsync(ct);
        var cumulative = LearningMonitoringQueries.Attendance(db, scope, new DateOnly(1900, 1, 1), period.To, period.EndLocalTime)
            .Where(a => a.Status == AttendanceStatus.Absent);
        var attention = from p in pairs
                        join c in MonitoringQueries.Classes(db, scope) on p.ClassId equals c.Id
                        join u in db.Users.AsNoTracking() on p.StudentId equals u.Id
                        join policy in db.CourseAttendancePolicies.AsNoTracking() on c.CourseId equals policy.CourseId into policies
                        from policy in policies.DefaultIfEmpty()
                        let absences = cumulative.Count(a => a.ClassId == p.ClassId && a.StudentId == p.StudentId)
                        where p.Missing > 0 || p.Low >= MinimumLowResults || policy != null && policy.MaxAbsences != null && absences > 0 && absences >= policy.MaxAbsences
                        select new { p.StudentId, Name = u.FullName, p.ClassId, ClassName = c.Name, CourseName = c.Course.Name, ProgramName = c.Course.Program.Name, MissingAssignments = p.Missing, LowResults = p.Low, Absences = absences, AbsenceLimit = policy == null ? null : policy.MaxAbsences };
        attention = attentionReason switch {
            "MissingWork" => attention.Where(r => r.MissingAssignments > 0),
            "LowScore" => attention.Where(r => r.LowResults >= MinimumLowResults),
            "Absent" => attention.Where(r => r.AbsenceLimit != null && r.Absences > 0 && r.Absences >= r.AbsenceLimit),
            _ => attention
        };
        var rows = await attention.OrderByDescending(r => r.LowResults).ThenByDescending(r => r.MissingAssignments)
            .ThenByDescending(r => r.Absences).ThenBy(r => r.Name).ThenBy(r => r.StudentId).ThenBy(r => r.ClassId).Skip((attentionPage - 1) * attentionLimit).Take(attentionLimit).Select(r => new MonitoringAttentionDto(r.StudentId, r.Name, r.ClassId, r.ClassName, r.CourseName, r.ProgramName, r.MissingAssignments, r.LowResults, r.Absences, r.AbsenceLimit)).ToListAsync(ct);
        var classGrades = await pairs.Where(p => visibleClasses.Contains(p.ClassId)).GroupBy(p => p.ClassId)
            .Select(g => new MonitoringClassGradeDto(g.Key, g.Sum(p => p.Samples) == 0 ? null : (decimal?)(g.Sum(p => p.ScoreSum) / g.Sum(p => p.Samples)), g.Sum(p => p.Samples))).ToListAsync(ct);
        var classIds = ClassIds(db, scope, period);
        var sessions = db.Sessions.AsNoTracking().Where(s => classIds.Contains(s.ClassId)
            && s.Status != SessionStatus.Cancelled && s.SessionDate >= period.From
            && (s.SessionDate < period.To || s.SessionDate == period.To && s.EndTime <= period.EndLocalTime));
        return new(await classIds.CountAsync(ct), await pairs.Select(p => p.StudentId).Distinct().CountAsync(ct),
            await pairs.Where(p => p.Evidence > 0).Select(p => p.StudentId).Distinct().CountAsync(ct),
            grade == null || grade.Samples == 0 ? null : grade.Sum / grade.Samples, grade?.Samples ?? 0,
            await pairs.Where(p => p.Samples > 0).Select(p => p.StudentId).Distinct().CountAsync(ct),
            await attention.Select(p => p.StudentId).Distinct().CountAsync(ct), await attention.CountAsync(ct), rows, classGrades,
            await sessions.CountAsync(ct), await sessions.CountAsync(s => s.Status == SessionStatus.Done, ct));
    }
}
