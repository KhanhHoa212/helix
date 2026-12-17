using MockQueryable.Moq;
using Helix.Application.Common.Exceptions;
using Helix.Application.Features.AiReports;
using Helix.Domain.Enums;

namespace Helix.UnitTests.Features.AiReports;

public class AiFeatureReportTests
{
    private static GetAiFeatureReportQueryHandler Handler(AiReportTestContext t) => new(t.Db, t.CurrentUser, t.Clock, t.Catalog);

    private static Task<AiFeatureReportDto> Run(AiReportTestContext t, int days = 30) =>
        Handler(t).Handle(new GetAiFeatureReportQuery(AiFeature.PracticeConversation, days), default);

    [Fact]
    public async Task Handle_NonAdmin_ThrowsForbidden()
    {
        var t = new AiReportTestContext(UserRole.Mentor);

        await Assert.ThrowsAsync<ForbiddenAccessException>(() => Run(t));
    }

    [Fact]
    public async Task Handle_ByModel_P95AndFallbacks()
    {
        var t = new AiReportTestContext();
        for (var i = 1; i <= 20; i++) t.Add(latencyMs: i * 1000, model: "m1");
        t.Add(model: "m2", fallback: true, outcome: AiUsageOutcome.Failed, error: "AI_TIMEOUT");
        t.Add(model: "m2", fallback: true, latencyMs: 4000);

        var report = await Run(t);

        var m1 = report.ByModel.Single(r => r.Model == "m1");
        Assert.Equal(20, m1.Operations);
        Assert.Equal(19.0, m1.P95LatencySeconds);
        Assert.Equal(10.5, m1.AverageLatencySeconds);
        Assert.Equal(1.0, m1.SuccessRate);
        Assert.Equal(0, m1.FallbackOperations);
        var m2 = report.ByModel.Single(r => r.Model == "m2");
        Assert.Equal(2, m2.Operations);
        Assert.Equal(0.5, m2.SuccessRate);
        Assert.Equal(4.0, m2.P95LatencySeconds);
        Assert.Equal(2, m2.FallbackOperations);
        Assert.Equal(["m1", "m2"], report.ByModel.Select(r => r.Model));
    }

    [Fact]
    public async Task Handle_ByModel_FailedOnlyModelHasNoLatency_AndNullModelIsListed()
    {
        var t = new AiReportTestContext();
        t.Add(model: null, outcome: AiUsageOutcome.Failed, error: "AI_NOT_SENT");

        var report = await Run(t);

        var row = Assert.Single(report.ByModel);
        Assert.Null(row.Model);
        Assert.Null(row.P95LatencySeconds);
        Assert.Null(row.AverageLatencySeconds);
        Assert.Equal(0.0, row.SuccessRate);
    }

    [Fact]
    public async Task Handle_Errors_OrderedByCountThenCode()
    {
        var t = new AiReportTestContext();
        t.Add(outcome: AiUsageOutcome.Failed, error: "AI_TIMEOUT");
        t.Add(outcome: AiUsageOutcome.Failed, error: "AI_RATE_LIMITED");
        t.Add(outcome: AiUsageOutcome.Failed, error: "AI_TIMEOUT");
        t.Add(outcome: AiUsageOutcome.Failed, error: "AI_ACCESS_DENIED");
        t.Add(outcome: AiUsageOutcome.Canceled);
        t.Add();

        var report = await Run(t);

        Assert.Equal(
            [("AI_TIMEOUT", 2), ("AI_ACCESS_DENIED", 1), ("AI_RATE_LIMITED", 1)],
            report.Errors.Select(e => (e.ErrorCode, e.Count)));
    }

    [Fact]
    public async Task Handle_StatusAndRecent_AreForTheFeatureOverLast24Hours()
    {
        var t = new AiReportTestContext();
        for (var i = 0; i < 10; i++)
            t.Add(outcome: AiUsageOutcome.Failed, day: AiReportTestContext.Today.AddDays(-3));
        t.Add(outcome: AiUsageOutcome.Failed, error: "AI_TIMEOUT");
        for (var i = 0; i < 3; i++) t.Add(AiFeature.ListeningQuiz, AiUsageOutcome.Failed);

        var report = await Run(t, days: 7);

        Assert.Equal(AiFeatureStatus.Healthy, report.Status);
        Assert.Equal(1, report.Recent.Failed);
        Assert.Equal("AI_TIMEOUT", report.Recent.TopErrorCode);
    }

    [Fact]
    public async Task Handle_ErrorBreakdown_ByCodeModelAndDay()
    {
        var t = new AiReportTestContext();
        var yesterday = AiReportTestContext.Today.AddDays(-1);
        DateTimeOffset Utc(int d, int h, int m = 0) => new(2026, 12, d, h, m, 0, TimeSpan.Zero);
        t.Add(outcome: AiUsageOutcome.Failed, error: "AI_TIMEOUT", model: "m1", day: yesterday, occurredAt: Utc(3, 4));
        t.Add(outcome: AiUsageOutcome.Failed, error: "AI_TIMEOUT", model: "m2", day: yesterday, occurredAt: Utc(3, 6));
        for (var i = 0; i < 2; i++)
            t.Add(outcome: AiUsageOutcome.Failed, error: "AI_RATE_LIMITED", model: null, occurredAt: Utc(4, 1));
        t.Add(outcome: AiUsageOutcome.Failed, model: "m1", occurredAt: Utc(4, 0, 30)).ErrorCode = null;
        t.Add(model: "m1");
        t.Add(AiFeature.ListeningQuiz, AiUsageOutcome.Failed, error: "AI_TIMEOUT");

        var report = await Run(t, days: 7);

        Assert.Equal(
            [
                new AiUsageErrorRowDto("AI_RATE_LIMITED", 2, Utc(4, 1), null),
                new AiUsageErrorRowDto("AI_TIMEOUT", 2, Utc(3, 6), "m1"),
                new AiUsageErrorRowDto("AI_FAILED", 1, Utc(4, 0, 30), "m1"),
            ],
            report.Errors);
        Assert.Equal(
            [new AiUsageErrorModelRowDto("m1", 2), new(null, 2), new("m2", 1)],
            report.ErrorsByModel);
        Assert.Equal([new DateOnly(2026, 12, 3), new DateOnly(2026, 12, 4)], report.ErrorDays.Select(d => d.Date));
    }

    [Fact]
    public async Task Handle_SystemOperations_CountsNullUser()
    {
        var t = new AiReportTestContext();
        t.Add(userId: null);
        t.Add(userId: null);
        t.Add(userId: 100);

        var report = await Run(t);

        Assert.Equal(2, report.SystemOperations);
        Assert.Equal(3, report.Totals.Operations);
        Assert.Equal(1, report.Totals.DistinctUsers);
    }

    [Fact]
    public async Task Handle_OtherFeaturesIgnored()
    {
        var t = new AiReportTestContext();
        t.Add(AiFeature.PracticeConversation);
        t.Add(AiFeature.ListeningQuiz);
        t.Add(AiFeature.ListeningQuiz, AiUsageOutcome.Failed);
        t.Add(AiFeature.ListeningQuiz, day: AiReportTestContext.Today.AddDays(-40));
        t.Add(AiFeature.ListeningQuiz, day: AiReportTestContext.Today.AddDays(-100)); // tracking predates the previous window

        var report = await Run(t, days: 30);

        Assert.Equal(1, report.Totals.Operations);
        Assert.Equal(0, report.Previous!.Operations);
        Assert.Empty(report.Errors);
        Assert.Equal(AiFeature.PracticeConversation, report.Feature);
        Assert.Equal(AiProviderKindOf(report), report.Provider);
        Assert.Equal(["gemini-2.5-flash"], report.Models);
        Assert.Equal(30, report.Daily.Count);
    }

    private static Helix.Application.Contracts.Services.AiProviderKind AiProviderKindOf(AiFeatureReportDto _) =>
        Helix.Application.Contracts.Services.AiProviderKind.Gemini;

    [Fact]
    public async Task Handle_FeatureWithoutRows_IdleWithZeroFilledDaily()
    {
        var t = new AiReportTestContext();

        var report = await Run(t, days: 7);

        Assert.Equal(AiFeatureStatus.Idle, report.Status);
        Assert.Null(report.Totals.SuccessRate);
        Assert.Null(report.LastUsedAt);
        Assert.Null(report.MetricsSince);
        Assert.Empty(report.ByModel);
        Assert.Equal(7, report.Daily.Count);
    }

    [Fact]
    public async Task Handle_PreviousAndMetricsSince_AreForTheFeature()
    {
        var t = new AiReportTestContext();
        var first = t.Add(day: AiReportTestContext.Today.AddDays(-40));
        t.Add(AiFeature.ListeningQuiz, day: AiReportTestContext.Today.AddDays(-100));
        t.Add(day: AiReportTestContext.Today.AddDays(-35));
        var last = t.Add();

        var report = await Run(t, days: 30);

        Assert.Equal(1, report.Totals.Operations);
        Assert.Equal(2, report.Previous!.Operations);
        Assert.Equal(first.OccurredAt, report.MetricsSince);
        Assert.Equal(last.OccurredAt, report.LastUsedAt);
    }

    [Theory]
    [InlineData(1)]
    [InlineData(2)]
    [InlineData(20)]
    [InlineData(21)]
    public async Task Handle_P95_EqualsNearestRankOfTheSameData(int count)
    {
        var t = new AiReportTestContext();
        var latencies = Enumerable.Range(1, count).Select(i => (i * 7919 % 1000 + 1) * 10).ToList(); // unsorted
        foreach (var latency in latencies) t.Add(latencyMs: latency, model: "m1");
        t.Add(latencyMs: 99_999, model: "m1", outcome: AiUsageOutcome.Failed); // failed rows never count

        var report = await Run(t);

        var expected = Helix.Application.Features.ClassAssistant.Queries.GetReport.GetClassAssistantReportQueryHandler
            .Percentile95(latencies.Order().ToList()) / 1000.0;
        Assert.Equal(expected, report.ByModel.Single(r => r.Model == "m1").P95LatencySeconds);
    }

    [Fact]
    public async Task Handle_P95_NullModelHasItsOwnPercentile()
    {
        var t = new AiReportTestContext();
        for (var i = 1; i <= 20; i++) t.Add(latencyMs: i * 1000, model: null);
        t.Add(latencyMs: 500_000, model: "m1");

        var report = await Run(t);

        Assert.Equal(19.0, report.ByModel.Single(r => r.Model is null).P95LatencySeconds);
        Assert.Equal(500.0, report.ByModel.Single(r => r.Model == "m1").P95LatencySeconds);
    }

    [Fact]
    public async Task Handle_PreviousWindowStartsBeforeTheFirstEvent_PreviousIsNull()
    {
        var t = new AiReportTestContext();
        t.Add(day: AiReportTestContext.Today.AddDays(-58)); // 30 days: PreviousFrom is Today - 59

        var report = await Run(t, days: 30);

        Assert.Null(report.Previous);
    }

    [Fact]
    public async Task Handle_FirstEventOnPreviousFromDay_PreviousIsReturned()
    {
        var t = new AiReportTestContext();
        t.Add(day: AiReportTestContext.Today.AddDays(-59));

        var report = await Run(t, days: 30);

        Assert.NotNull(report.Previous);
        Assert.Equal(1, report.Previous!.Operations);
    }

    [Fact]
    public async Task Handle_NoEvents_PreviousIsNull()
    {
        var report = await Run(new AiReportTestContext());

        Assert.Null(report.Previous);
    }

    private sealed class CountingEvents(IEnumerable<Helix.Domain.Entities.AiUsageEvent> source, int emptyFrom = int.MaxValue)
        : IEnumerable<Helix.Domain.Entities.AiUsageEvent>
    {
        public int Enumerations;

        public IEnumerator<Helix.Domain.Entities.AiUsageEvent> GetEnumerator() =>
            (++Enumerations >= emptyFrom ? [] : source.ToList()).GetEnumerator();

        System.Collections.IEnumerator System.Collections.IEnumerable.GetEnumerator() => GetEnumerator();
    }

    [Fact]
    public async Task Handle_P95QueryFindsNoRow_P95IsNullAndNothingThrows()
    {
        // The p95 query is the last read of the events. Learn how many reads a healthy run makes, then let the rows
        // vanish for that last read only (as if the daily purge ran in between).
        var healthy = new AiReportTestContext();
        healthy.Add(latencyMs: 2000);
        var probe = new CountingEvents(healthy.Events);
        healthy.Context.SetupGet(c => c.AiUsageEvents)
            .Returns(() => probe.BuildMockDbSet().Object);
        await Run(healthy);

        var t = new AiReportTestContext();
        t.Add(latencyMs: 2000);
        var racing = new CountingEvents(t.Events, emptyFrom: probe.Enumerations);
        t.Context.SetupGet(c => c.AiUsageEvents)
            .Returns(() => racing.BuildMockDbSet().Object);

        var report = await Run(t);

        var row = Assert.Single(report.ByModel);
        Assert.Equal(1, row.Operations);
        Assert.Null(row.P95LatencySeconds);
    }
}
