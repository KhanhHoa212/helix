using Helix.Application.Features.Assessments.Queries.GetPlacementOverview;
using Helix.Domain.Enums;
using Helix.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace Helix.UnitTests.Features.Assessments;

/// <summary>SQL generation only, like the existing model metadata tests; never opens a connection.</summary>
public class PlacementOverviewQueryShapeTests
{
    [Theory]
    [InlineData(false, true)]
    [InlineData(true, true)]
    [InlineData(false, false)]
    [InlineData(true, false)]
    public void BuildRowsQuery_WithFilters_TranslatesPagingAndAggregateWithoutLoadingHistory(bool filtered, bool resultSchema)
    {
        using var db = new ApplicationDbContext(new DbContextOptionsBuilder<ApplicationDbContext>()
            .UseNpgsql("Host=localhost;Database=metadata_only;Username=unused;Password=unused").Options);
        var request = filtered ? new GetPlacementOverviewQuery("student", PlacementProgressStatus.Completed, ProgramId: 1)
            : new GetPlacementOverviewQuery();
        var rows = GetPlacementOverviewQueryHandler.BuildRowsQuery(db, request, resultSchema);

        var pageSql = rows.OrderByDescending(row => row.TestedAt.HasValue).ThenByDescending(row => row.TestedAt)
            .ThenBy(row => row.FullName).ThenBy(row => row.StudentId).Skip(20).Take(20).ToQueryString();
        // The same aggregate the handler runs for the summary tiles.
        var aggregateSql = rows.GroupBy(row => 1).Select(group => new PlacementOverviewSummary(
            group.Count(),
            group.Count(row => row.Status == PlacementProgressStatus.NotStarted),
            group.Count(row => row.Status == PlacementProgressStatus.InProgress),
            group.Count(row => row.Status == PlacementProgressStatus.Completed),
            group.Count(row => row.Status == PlacementProgressStatus.Expired),
            group.Count(row => row.HasResult))).ToQueryString();

        Assert.Contains("LIMIT", pageSql, StringComparison.OrdinalIgnoreCase);
        Assert.Contains("OFFSET", pageSql, StringComparison.OrdinalIgnoreCase);
        Assert.Contains("count", aggregateSql, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public void CefrCountsAndFilter_TranslateToSql()
    {
        using var db = new ApplicationDbContext(new DbContextOptionsBuilder<ApplicationDbContext>()
            .UseNpgsql("Host=localhost;Database=metadata_only;Username=unused;Password=unused").Options);
        var scope = GetPlacementOverviewQueryHandler.BuildRowsQuery(db, new GetPlacementOverviewQuery(), resultSchema: true);

        // The same grouping the handler runs for the level distribution.
        var countsSql = scope.Where(row => row.HasResult && row.EstimatedCefr != null)
            .GroupBy(row => row.EstimatedCefr!)
            .Select(group => new { Level = group.Key, Count = group.Count() }).ToQueryString();
        var filteredSql = GetPlacementOverviewQueryHandler.ApplyListFilters(scope, new GetPlacementOverviewQuery(Cefr: "B1"))
            .Take(20).ToQueryString();

        Assert.Contains("GROUP BY", countsSql, StringComparison.OrdinalIgnoreCase);
        Assert.Contains("B1", filteredSql, StringComparison.OrdinalIgnoreCase);
    }
}
