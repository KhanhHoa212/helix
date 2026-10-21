using Helix.Application.Features.Assessments.Queries.GetPlacementOverview;
using Helix.Domain.Enums;
using Helix.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace Helix.UnitTests.Features.Assessments;

/// <summary>SQL generation only, like the existing model metadata tests; never opens a connection.</summary>
public class PlacementOverviewQueryShapeTests
{
    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public void BuildRowsQuery_WithFilters_TranslatesPagingAndAggregateWithoutLoadingHistory(bool filtered)
    {
        using var db = new ApplicationDbContext(new DbContextOptionsBuilder<ApplicationDbContext>()
            .UseNpgsql("Host=localhost;Database=metadata_only;Username=unused;Password=unused").Options);
        var request = filtered ? new GetPlacementOverviewQuery(CourseLevel.Beginner, "student", PlacementProgressStatus.Completed, ProgramId: 1)
            : new GetPlacementOverviewQuery();
        var rows = GetPlacementOverviewQueryHandler.BuildRowsQuery(db, request);

        var pageSql = rows.OrderByDescending(row => row.TestedAt.HasValue).ThenByDescending(row => row.TestedAt)
            .ThenBy(row => row.FullName).ThenBy(row => row.StudentId).Skip(20).Take(20).ToQueryString();
        var aggregateSql = rows.GroupBy(row => 1).Select(group => new
        {
            Count = group.Count(), Done = group.Count(row => row.Status == PlacementProgressStatus.Completed),
            Average = group.Average(row => row.Percent) ?? 0
        }).ToQueryString();

        Assert.Contains("LIMIT", pageSql, StringComparison.OrdinalIgnoreCase);
        Assert.Contains("OFFSET", pageSql, StringComparison.OrdinalIgnoreCase);
        Assert.Contains("avg", aggregateSql, StringComparison.OrdinalIgnoreCase);
    }
}
