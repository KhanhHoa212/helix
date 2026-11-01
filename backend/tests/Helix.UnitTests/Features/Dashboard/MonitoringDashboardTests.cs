using Helix.Application.Features.Dashboard;
using Helix.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
namespace Helix.UnitTests.Features.Dashboard;
public class MonitoringDashboardTests
{
    [Theory]
    [InlineData(null,false)] [InlineData(0d,true)] [InlineData(49.99,true)] [InlineData(50d,false)] [InlineData(100d,false)]
    public void PublishedScore_UsesStrictFiveOutOfTenBoundary(double? value,bool expected) =>
        Assert.Equal(expected, MonitoringDashboardQueries.IsLowScore(value.HasValue?(decimal?)value.Value:null));
    [Theory]
    [InlineData(0,false)] [InlineData(1,false)] [InlineData(2,true)] [InlineData(3,true)]
    public void LowResultReview_RequiresTwoPublishedAssignments(int count,bool expected) => Assert.Equal(expected,MonitoringDashboardQueries.NeedsScoreReview(count));
    [Theory]
    [InlineData(false)] [InlineData(true)]
    public void DashboardPopulationAndAttention_TranslateOnPostgres(bool hope)
    {
        using var db=new ApplicationDbContext(new DbContextOptionsBuilder<ApplicationDbContext>().UseNpgsql("Host=localhost;Database=unused;Username=unused;Password=unused").Options);
        var scope=new MonitoringScope { ClassId=3, AudienceStudents=hope?db.ImportBatchRows.Where(r=>r.CreatedUserId!=null).Select(r=>r.CreatedUserId!.Value):null };
        var period=MonitoringPeriod.Resolve(scope,new DateTime(2026,11,1,10,0,0,DateTimeKind.Utc));
        var population=MonitoringDashboardQueries.Pairs(db,scope,period);
        Assert.Contains("UNION ALL",population.ToQueryString());
        Assert.Contains("GROUP BY",population.GroupBy(_=>1).Select(g=>new{Sum=g.Sum(r=>r.ScoreSum),Samples=g.Sum(r=>r.Samples)}).ToQueryString());
        Assert.Contains("course_attendance_policies",MonitoringDashboardQueries.AttentionPairs(db,scope,period).ToQueryString());
    }
}
