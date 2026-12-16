using Helix.Application.Common.Exceptions;
using Helix.Application.Features.AiReports;
using Helix.Domain.Enums;

namespace Helix.UnitTests.Features.AiReports;

public class AiReportOverviewTests
{
    private static GetAiReportOverviewQueryHandler Handler(AiReportTestContext t) => new(t.Db, t.CurrentUser, t.Clock, t.Catalog);

    [Fact]
    public async Task Handle_NonAdmin_ThrowsForbidden()
    {
        var t = new AiReportTestContext(UserRole.Coordinator);

        await Assert.ThrowsAsync<ForbiddenAccessException>(() => Handler(t).Handle(new GetAiReportOverviewQuery(), default));
    }

    [Fact]
    public async Task Handle_EmptyTable_ReturnsAll18FeaturesIdleOrNotConfiguredZeroFilledDaily()
    {
        var t = new AiReportTestContext();

        var report = await Handler(t).Handle(new GetAiReportOverviewQuery(30), default);

        Assert.Equal(18, report.Features.Count);
        Assert.Equal(Enum.GetValues<AiFeature>(), report.Features.Select(f => f.Feature));
        Assert.All(report.Features, f => Assert.Equal(AiFeatureStatus.Idle, f.Status));
        Assert.All(report.Features, f => Assert.Null(f.LastUsedAt));
        Assert.Equal(30, report.Daily.Count);
        Assert.All(report.Daily, d => Assert.Equal(0, d.Operations));
        Assert.Equal(new DateOnly(2026, 11, 5), report.From);
        Assert.Equal(new DateOnly(2026, 12, 4), report.To);
        Assert.Null(report.Totals.SuccessRate);
        Assert.Null(report.Totals.AverageLatencySeconds);
        Assert.Null(report.Previous);
        Assert.Null(report.MetricsSince);
    }

    [Fact]
    public async Task Handle_SuccessRate_ExcludesCanceled()
    {
        var t = new AiReportTestContext();
        for (var i = 0; i < 3; i++) t.Add(outcome: AiUsageOutcome.Succeeded);
        t.Add(outcome: AiUsageOutcome.Failed);
        for (var i = 0; i < 4; i++) t.Add(outcome: AiUsageOutcome.Canceled);

        var report = await Handler(t).Handle(new GetAiReportOverviewQuery(7), default);

        Assert.Equal(8, report.Totals.Operations);
        Assert.Equal(3, report.Totals.Succeeded);
        Assert.Equal(1, report.Totals.Failed);
        Assert.Equal(4, report.Totals.Canceled);
        Assert.Equal(0.75, report.Totals.SuccessRate);
        Assert.Equal(1.0, report.Totals.AverageLatencySeconds);
        Assert.Equal(8, report.Totals.Requests);
        Assert.Equal(80, report.Totals.InputTokens);
        Assert.Equal(1, report.Totals.DistinctUsers);
    }

    [Fact]
    public async Task Handle_AllCanceled_SuccessRateNullAndNoDivisionByZero()
    {
        var t = new AiReportTestContext();
        t.Add(outcome: AiUsageOutcome.Canceled);

        var report = await Handler(t).Handle(new GetAiReportOverviewQuery(7), default);

        Assert.Null(report.Totals.SuccessRate);
        Assert.Null(report.Totals.AverageLatencySeconds);
        Assert.Equal(AiFeatureStatus.Healthy, report.Features.Single(f => f.Feature == AiFeature.PracticeConversation).Status);
    }

    [Fact]
    public async Task Handle_PreviousPeriod_CountsOnlyPriorWindow()
    {
        var t = new AiReportTestContext();
        t.Add(day: AiReportTestContext.Today);                       // current
        t.Add(day: AiReportTestContext.Today.AddDays(-6));           // current (first day of 7)
        t.Add(day: AiReportTestContext.Today.AddDays(-7));           // previous
        t.Add(day: AiReportTestContext.Today.AddDays(-13));          // previous (last day of 14)
        t.Add(day: AiReportTestContext.Today.AddDays(-14));          // older: in neither

        var report = await Handler(t).Handle(new GetAiReportOverviewQuery(7), default);

        Assert.Equal(2, report.Totals.Operations);
        Assert.Equal(2, report.Previous!.Operations);
        Assert.Equal(2, report.Daily.Sum(d => d.Operations));
    }

    [Fact]
    public async Task Handle_Status_AttentionAtTenPercentWithFiveOperations()
    {
        var t = new AiReportTestContext();
        for (var i = 0; i < 9; i++) t.Add(AiFeature.PracticeConversation);
        t.Add(AiFeature.PracticeConversation, AiUsageOutcome.Failed);
        for (var i = 0; i < 3; i++) t.Add(AiFeature.ListeningQuiz);
        t.Add(AiFeature.ListeningQuiz, AiUsageOutcome.Failed);

        var report = await Handler(t).Handle(new GetAiReportOverviewQuery(7), default);

        Assert.Equal(AiFeatureStatus.Attention, report.Features.Single(f => f.Feature == AiFeature.PracticeConversation).Status);
        Assert.Equal(AiFeatureStatus.Healthy, report.Features.Single(f => f.Feature == AiFeature.ListeningQuiz).Status);
    }

    [Fact]
    public async Task Handle_NotConfiguredWins_OverUsage()
    {
        var t = new AiReportTestContext(gemini: new Helix.Infrastructure.Options.GeminiOptions { ApiKey = "" });
        t.Add(AiFeature.CatalogReview);

        var report = await Handler(t).Handle(new GetAiReportOverviewQuery(7), default);

        var feature = report.Features.Single(f => f.Feature == AiFeature.CatalogReview);
        Assert.Equal(AiFeatureStatus.NotConfigured, feature.Status);
        Assert.Equal(1, feature.Totals.Operations);
    }

    [Fact]
    public async Task Handle_LocalDayBoundary_UsesLocalDay()
    {
        var t = new AiReportTestContext();
        // 17:30 UTC on 3 Dec is 00:30 on 4 Dec in Vietnam: the writer stores 4 Dec as the local day.
        t.Add(day: new DateOnly(2026, 12, 4), occurredAt: new DateTimeOffset(2026, 12, 3, 17, 30, 0, TimeSpan.Zero));

        var report = await Handler(t).Handle(new GetAiReportOverviewQuery(1), default);

        Assert.Single(report.Daily);
        Assert.Equal(new DateOnly(2026, 12, 4), report.Daily[0].Date);
        Assert.Equal(1, report.Daily[0].Operations);
    }

    [Fact]
    public async Task Handle_DistinctUsers_AreNotDoubleCountedAcrossFeatures()
    {
        var t = new AiReportTestContext();
        t.Add(AiFeature.PracticeConversation, userId: 100);
        t.Add(AiFeature.ListeningQuiz, userId: 100);
        t.Add(AiFeature.ListeningQuiz, userId: 101);
        t.Add(AiFeature.ListeningQuiz, userId: null);

        var report = await Handler(t).Handle(new GetAiReportOverviewQuery(7), default);

        Assert.Equal(2, report.Totals.DistinctUsers);
        Assert.Equal(2, report.Features.Single(f => f.Feature == AiFeature.ListeningQuiz).Totals.DistinctUsers);
        Assert.Equal(1, report.Features.Single(f => f.Feature == AiFeature.PracticeConversation).Totals.DistinctUsers);
    }

    [Fact]
    public async Task Handle_MetricsSinceAndLastUsed_SpanAllTime()
    {
        var t = new AiReportTestContext();
        var oldest = new DateTimeOffset(2025, 1, 2, 3, 0, 0, TimeSpan.Zero);
        t.Add(AiFeature.SkillWorkout, day: new DateOnly(2025, 1, 2), occurredAt: oldest);
        var recent = t.Add(AiFeature.ListeningQuiz);

        var report = await Handler(t).Handle(new GetAiReportOverviewQuery(7), default);

        Assert.Equal(oldest, report.MetricsSince);
        Assert.Equal(oldest, report.Features.Single(f => f.Feature == AiFeature.SkillWorkout).LastUsedAt);
        Assert.Equal(recent.OccurredAt, report.Features.Single(f => f.Feature == AiFeature.ListeningQuiz).LastUsedAt);
        Assert.Equal(0, report.Features.Single(f => f.Feature == AiFeature.SkillWorkout).Totals.Operations);
    }

    [Fact]
    public async Task Handle_Daily_SumsTokensAndFailures()
    {
        var t = new AiReportTestContext();
        t.Add(input: 10, output: 5, thinking: 1);
        t.Add(outcome: AiUsageOutcome.Failed, input: null, output: null, thinking: null);

        var report = await Handler(t).Handle(new GetAiReportOverviewQuery(7), default);

        var today = report.Daily[^1];
        Assert.Equal(2, today.Operations);
        Assert.Equal(1, today.Failed);
        Assert.Equal(16, today.Tokens);
    }

    [Fact]
    public async Task Handle_Status_UsesTheLast24HoursNotThePeriod()
    {
        var t = new AiReportTestContext();
        for (var i = 0; i < 10; i++)
            t.Add(AiFeature.PracticeConversation, AiUsageOutcome.Failed, day: AiReportTestContext.Today.AddDays(-3));
        t.Add(AiFeature.PracticeConversation);
        for (var i = 0; i < 2; i++)
            t.Add(AiFeature.ListeningQuiz, AiUsageOutcome.Failed, day: AiReportTestContext.Today.AddDays(-1));
        t.Add(AiFeature.CatalogReview, day: AiReportTestContext.Today.AddDays(-3));

        var report = await Handler(t).Handle(new GetAiReportOverviewQuery(7), default);

        Assert.Equal(AiFeatureStatus.Healthy, report.Features.Single(f => f.Feature == AiFeature.PracticeConversation).Status);
        Assert.Equal(AiFeatureStatus.Attention, report.Features.Single(f => f.Feature == AiFeature.ListeningQuiz).Status);
        var review = report.Features.Single(f => f.Feature == AiFeature.CatalogReview);
        Assert.Equal(AiFeatureStatus.Idle, review.Status);
        Assert.Equal(1, review.Totals.Operations);
    }

    private static DateTimeOffset Utc(int day, int hour, int minute = 0, int second = 0) =>
        new(2026, 12, day, hour, minute, second, TimeSpan.Zero);

    [Fact]
    public async Task Handle_Recent_PerFeatureLast24Hours()
    {
        var t = new AiReportTestContext();
        t.Add(AiFeature.PracticeConversation, AiUsageOutcome.Failed, error: "AI_TIMEOUT", occurredAt: Utc(4, 1));
        t.Add(AiFeature.PracticeConversation, AiUsageOutcome.Failed, error: "AI_TIMEOUT", occurredAt: Utc(4, 2));
        t.Add(AiFeature.PracticeConversation);
        t.Add(AiFeature.PracticeConversation, AiUsageOutcome.Canceled);
        t.Add(AiFeature.PracticeConversation, AiUsageOutcome.Failed, day: AiReportTestContext.Today.AddDays(-3));

        var report = await Handler(t).Handle(new GetAiReportOverviewQuery(7), default);

        Assert.Equal(
            new AiRecentActivityDto(4, 1, 2, 1, Utc(4, 2), "AI_TIMEOUT"),
            report.Features.Single(f => f.Feature == AiFeature.PracticeConversation).Recent);
        Assert.Equal(
            new AiRecentActivityDto(0, 0, 0, 0, null, null),
            report.Features.Single(f => f.Feature == AiFeature.ListeningQuiz).Recent);
    }

    [Fact]
    public async Task Handle_Recent_WindowStartsExactly24HoursAgo()
    {
        var t = new AiReportTestContext();
        var day = new DateOnly(2026, 12, 3);
        t.Add(day: day, occurredAt: Utc(3, 3));
        t.Add(day: day, occurredAt: Utc(3, 2, 59, 59));

        var report = await Handler(t).Handle(new GetAiReportOverviewQuery(7), default);

        Assert.Equal(1, report.Features.Single(f => f.Feature == AiFeature.PracticeConversation).Recent.Operations);
    }

    [Fact]
    public async Task Handle_LastUsedAt_PrefersTheWindowAndProbesOtherwise()
    {
        var t = new AiReportTestContext();
        var old = AiReportTestContext.Today.AddDays(-20);
        t.Add(AiFeature.ListeningQuiz, day: old);
        t.Add(AiFeature.ListeningQuiz, occurredAt: Utc(4, 1));
        var probed = t.Add(AiFeature.PracticeSummary, day: old);

        var report = await Handler(t).Handle(new GetAiReportOverviewQuery(7), default);

        Assert.Equal(Utc(4, 1), report.Features.Single(f => f.Feature == AiFeature.ListeningQuiz).LastUsedAt);
        Assert.Equal(probed.OccurredAt, report.Features.Single(f => f.Feature == AiFeature.PracticeSummary).LastUsedAt);
    }

    [Fact]
    public async Task Handle_Daily_SplitsTokens()
    {
        var t = new AiReportTestContext();
        t.Add(input: 10, output: 5, thinking: 1);
        t.Add(input: 20, output: null, thinking: 3);

        var report = await Handler(t).Handle(new GetAiReportOverviewQuery(7), default);

        var today = report.Daily[^1];
        Assert.Equal((30L, 5L, 4L, 39L), (today.InputTokens, today.OutputTokens, today.ThinkingTokens, today.Tokens));
        var empty = report.Daily[0];
        Assert.Equal((0L, 0L, 0L, 0L), (empty.InputTokens, empty.OutputTokens, empty.ThinkingTokens, empty.Tokens));
    }

    [Fact]
    public async Task Handle_ByModel_RollsUpAcrossFeaturesInThePeriod()
    {
        var t = new AiReportTestContext();
        t.Add(AiFeature.PracticeConversation, model: "m1", latencyMs: 1000);
        t.Add(AiFeature.PracticeConversation, AiUsageOutcome.Failed, model: "m1");
        t.Add(AiFeature.ListeningQuiz, model: "m1", latencyMs: 3000);
        t.Add(AiFeature.PracticeConversation, model: "m2");
        for (var i = 0; i < 3; i++) t.Add(AiFeature.PronunciationScoring, model: null);
        t.Add(model: "m3", day: AiReportTestContext.Today.AddDays(-8));

        var report = await Handler(t).Handle(new GetAiReportOverviewQuery(7), default);

        Assert.Equal(["m1", null, "m2"], report.ByModel.Select(r => r.Model));
        var m1 = report.ByModel[0];
        Assert.Equal(3, m1.Operations);
        Assert.Equal(2.0 / 3, m1.SuccessRate);
        Assert.Equal(2.0, m1.AverageLatencySeconds);
        Assert.Equal((30L, 15L, 3L), (m1.InputTokens, m1.OutputTokens, m1.ThinkingTokens));
    }

    [Fact]
    public async Task Handle_PreviousWindowStartsBeforeTheFirstEvent_PreviousIsNull()
    {
        var t = new AiReportTestContext();
        t.Add(day: AiReportTestContext.Today.AddDays(-12)); // 7 days: PreviousFrom is Today - 13
        t.Add();

        var report = await Handler(t).Handle(new GetAiReportOverviewQuery(7), default);

        Assert.Null(report.Previous);
        Assert.Equal(1, report.Totals.Operations);
    }

    [Fact]
    public async Task Handle_FirstEventOnOrBeforePreviousFrom_PreviousIsReturned()
    {
        var t = new AiReportTestContext();
        t.Add(day: AiReportTestContext.Today.AddDays(-13));
        t.Add();

        var report = await Handler(t).Handle(new GetAiReportOverviewQuery(7), default);

        Assert.NotNull(report.Previous);
        Assert.Equal(1, report.Previous!.Operations);
    }
}
