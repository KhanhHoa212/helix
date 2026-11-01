using Helix.Application.Features.Dashboard;
using Helix.Domain.Enums;
using Helix.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
namespace Helix.UnitTests.Features.Dashboard;

public class MonitoringSqlTranslationTests
{
    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public void ProductionObservations_AggregatesAndIdentity_TranslateToPostgreSql(bool hope)
    {
        using var db = new ApplicationDbContext(new DbContextOptionsBuilder<ApplicationDbContext>().UseNpgsql("Host=localhost;Database=unused;Username=unused;Password=unused").Options);
        var scope = new MonitoringScope { ProgramId = 1, CourseId = 2, ClassId = 3, StudentId = 4, AudienceStudents = hope ? db.ImportBatchRows.Where(r => r.CreatedUserId != null && r.ImportBatch.Status == ImportBatchStatus.Approved).Select(r => r.CreatedUserId!.Value) : null };
        var a = LearningMonitoringQueries.Attendance(db, scope, new(2026, 10, 1), new(2026, 10, 28), new(18, 0));
        Assert.Contains("attendance_records", a.ToQueryString());
        Assert.Contains("GROUP BY", a.GroupBy(r => r.ClassId).Select(g => new { Id = g.Key, Absent = g.Count(r => r.Status == AttendanceStatus.Absent), Unknown = g.Count(r => r.Status == null) }).ToQueryString());
        var w = LearningMonitoringQueries.Assignments(db, scope, new(2026, 10, 1, 0, 0, 0, TimeSpan.Zero), new(2026, 10, 28, 0, 0, 0, TimeSpan.Zero));
        Assert.Contains("submissions", w.ToQueryString());
        Assert.Contains("GROUP BY", w.GroupBy(r => r.ClassId).Select(g => new { Id = g.Key, Missing = g.Count(r => r.Missing) }).ToQueryString());
        var population = a.Select(r => new { r.ClassId, r.StudentId, Absent = r.Status == AttendanceStatus.Absent ? 1 : 0 }).Concat(w.Select(r => new { r.ClassId, r.StudentId, Absent = 0 })).GroupBy(r => new { r.ClassId, r.StudentId }).Select(g => new { g.Key.ClassId, g.Key.StudentId, Absent = g.Sum(r => r.Absent) });
        Assert.Contains("UNION ALL", population.OrderByDescending(r => r.Absent).ThenBy(r => r.StudentId).Skip(20).Take(20).ToQueryString());
    }
}
