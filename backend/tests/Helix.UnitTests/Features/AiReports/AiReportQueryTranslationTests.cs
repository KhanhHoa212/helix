using Helix.Application.Features.AiReports;
using Helix.Domain.Enums;
using Helix.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace Helix.UnitTests.Features.AiReports;

/// <summary>
/// MockQueryable runs LINQ in memory and would accept shapes Npgsql cannot translate. Rendering each query with
/// ToQueryString() uses the real provider's translator without opening a connection.
/// </summary>
public class AiReportQueryTranslationTests
{
    private static ApplicationDbContext CreateContext() =>
        new(new DbContextOptionsBuilder<ApplicationDbContext>().UseNpgsql("Host=localhost;Database=unused").Options);

    private static readonly DateOnly From = new(2026, 11, 5);
    private static readonly DateOnly To = new(2026, 12, 4);
    private static readonly DateTimeOffset Since = new(2026, 12, 3, 3, 0, 0, TimeSpan.Zero);

    public static TheoryData<string, Func<ApplicationDbContext, IQueryable>> Queries()
    {
        static IQueryable<Helix.Domain.Entities.AiUsageEvent> Window(ApplicationDbContext c, AiFeature? f = null) =>
            AiUsageAggregates.BuildWindowQuery(c, From, To, f);

        return new TheoryData<string, Func<ApplicationDbContext, IQueryable>>
        {
            { "feature totals", c => AiUsageAggregates.BuildFeatureTotalsQuery(Window(c)) },
            { "feature totals (one feature)", c => AiUsageAggregates.BuildFeatureTotalsQuery(Window(c, AiFeature.ListeningQuiz)) },
            { "distinct users", c => AiUsageAggregates.BuildDistinctUsersQuery(Window(c)) },
            { "daily", c => AiUsageAggregates.BuildDailyQuery(Window(c)) },
            { "by model", c => AiUsageAggregates.BuildByModelQuery(Window(c, AiFeature.PracticeConversation)) },
            { "model × feature", c => AiUsageAggregates.BuildModelFeatureQuery(Window(c)) },
            { "error cells", c => AiUsageAggregates.BuildErrorCellsQuery(Window(c, AiFeature.PracticeConversation)) },
            { "p95 latency (model)", c => AiUsageAggregates.BuildP95LatencyQuery(Window(c, AiFeature.PracticeConversation), "m1", 19) },
            { "p95 latency (null model)", c => AiUsageAggregates.BuildP95LatencyQuery(Window(c, AiFeature.PracticeConversation), null, 1) },
            { "last event (feature)", c => AiUsageAggregates.BuildLastEventQuery(c, AiFeature.PracticeConversation).Take(1) },
            { "recent activity (all)", c => AiUsageAggregates.BuildRecentActivityQuery(c, Since) },
            { "recent activity (feature)", c => AiUsageAggregates.BuildRecentActivityQuery(c, Since, AiFeature.PracticeConversation) },
            { "first event (all)", c => AiUsageAggregates.BuildFirstEventQuery(c).Take(1) },
            { "first event (feature)", c => AiUsageAggregates.BuildFirstEventQuery(c, AiFeature.PracticeConversation).Take(1) },
            { "per user", c => AiUsageAggregates.BuildUserUsageQuery(Window(c, AiFeature.PracticeConversation)) },
            { "user page", c => AiUsageAggregates.BuildUserPageQuery(
                AiUsageAggregates.BuildUserUsageQuery(Window(c, AiFeature.PracticeConversation)), 2, 10) },
        };
    }

    [Theory]
    [MemberData(nameof(Queries))]
    public void Query_TranslatesToSql(string name, Func<ApplicationDbContext, IQueryable> build)
    {
        using var context = CreateContext();

        var sql = build(context).ToQueryString();

        Assert.False(string.IsNullOrWhiteSpace(sql), name);
        Assert.Contains("ai_usage_events", sql);
    }
}
