using Helix.Application.Features.AiReports;
using Helix.Domain.Enums;

namespace Helix.UnitTests.Features.AiReports;

public class AiUsageAggregatesTests
{
    private static DateTimeOffset At(int day, int hour, int minute = 0) =>
        new(2026, 12, day, hour, minute, 0, TimeSpan.Zero);

    [Theory]
    [InlineData(false, 5, 0, 5, 0, AiFeatureStatus.NotConfigured)]
    [InlineData(true, 0, 0, 0, 0, AiFeatureStatus.Idle)]
    [InlineData(true, 10, 9, 1, 0, AiFeatureStatus.Attention)]
    [InlineData(true, 11, 10, 1, 0, AiFeatureStatus.Healthy)]
    [InlineData(true, 4, 3, 1, 0, AiFeatureStatus.Healthy)]
    [InlineData(true, 1, 0, 1, 0, AiFeatureStatus.Healthy)]
    [InlineData(true, 2, 0, 2, 0, AiFeatureStatus.Attention)]
    [InlineData(true, 3, 1, 2, 0, AiFeatureStatus.Healthy)]
    [InlineData(true, 4, 0, 0, 4, AiFeatureStatus.Healthy)]
    [InlineData(true, 5, 0, 2, 3, AiFeatureStatus.Attention)]
    public void Status_MatchesTheRule(
        bool configured, int operations, int succeeded, int failed, int canceled, AiFeatureStatus expected)
    {
        var recent = new AiRecentActivityDto(operations, succeeded, failed, canceled, null, null);

        Assert.Equal(expected, AiUsageAggregates.Status(configured, recent));
    }

    private static RecentActivityRow Recent(AiUsageOutcome outcome, string? code, int count, DateTimeOffset last) =>
        new() { Feature = AiFeature.PracticeConversation, Outcome = outcome, ErrorCode = code, Count = count, LastOccurredAt = last };

    [Fact]
    public void ToRecent_CountsOutcomesLastFailureAndTopCode()
    {
        var rows = new[]
        {
            Recent(AiUsageOutcome.Succeeded, null, 3, At(4, 3)),
            Recent(AiUsageOutcome.Failed, "AI_TIMEOUT", 2, At(4, 1)),
            Recent(AiUsageOutcome.Failed, "AI_RATE_LIMITED", 2, At(4, 2)),
            Recent(AiUsageOutcome.Canceled, null, 1, At(4, 3, 30)),
        };

        var result = AiUsageAggregates.ToRecent(rows);

        Assert.Equal(new AiRecentActivityDto(8, 3, 4, 1, At(4, 2), "AI_RATE_LIMITED"), result);
    }

    [Fact]
    public void ToRecent_NullCodeCountsAsAiFailed()
    {
        var rows = new[]
        {
            Recent(AiUsageOutcome.Failed, null, 1, At(4, 1)),
            Recent(AiUsageOutcome.Failed, "AI_FAILED", 1, At(4, 2)),
            Recent(AiUsageOutcome.Failed, "AI_TIMEOUT", 1, At(4, 3)),
        };

        var result = AiUsageAggregates.ToRecent(rows);

        Assert.Equal(3, result.Failed);
        Assert.Equal("AI_FAILED", result.TopErrorCode);
    }

    [Fact]
    public void ToRecent_NoRows_IsEmpty() =>
        Assert.Equal(new AiRecentActivityDto(0, 0, 0, 0, null, null), AiUsageAggregates.ToRecent([]));

    private static ModelFeatureRow Mf(
        string? model, AiFeature feature, int ops, int ok, int failed, long requests,
        long input, long output, long thinking, long latencyMs, int fallback) =>
        new()
        {
            Model = model, Feature = feature, Operations = ops, Succeeded = ok, Failed = failed, Requests = requests,
            InputTokens = input, OutputTokens = output, ThinkingTokens = thinking, SucceededLatencyMs = latencyMs,
            FallbackOperations = fallback
        };

    [Fact]
    public void ToOverviewByModel_SumsPerModelInEnumOrder()
    {
        var rows = new[]
        {
            Mf("m1", AiFeature.ListeningQuiz, 2, 2, 0, 2, 20, 10, 2, 2000, 0),
            Mf("m1", AiFeature.PracticeConversation, 3, 2, 1, 4, 30, 15, 3, 2000, 1),
            Mf(null, AiFeature.PronunciationScoring, 5, 5, 0, 5, 0, 0, 0, 5000, 0),
            Mf("m2", AiFeature.PracticeConversation, 5, 5, 0, 5, 50, 25, 5, 5000, 0),
        };

        var result = AiUsageAggregates.ToOverviewByModel(rows);

        Assert.Equal(["m1", "m2", null], result.Select(r => r.Model));
        var m1 = result[0];
        Assert.Equal([AiFeature.PracticeConversation, AiFeature.ListeningQuiz], m1.Features);
        Assert.Equal(5, m1.Operations);
        Assert.Equal(0.8, m1.SuccessRate);
        Assert.Equal(1.0, m1.AverageLatencySeconds);
        Assert.Equal(6, m1.Requests);
        Assert.Equal((50L, 25L, 5L), (m1.InputTokens, m1.OutputTokens, m1.ThinkingTokens));
        Assert.Equal(1, m1.FallbackOperations);
    }

    private static ErrorCellRow Cell(int day, string code, string? model, int count, DateTimeOffset last) =>
        new() { Day = new DateOnly(2026, 12, day), ErrorCode = code, Model = model, Count = count, LastOccurredAt = last };

    [Fact]
    public void ToErrorRows_ToErrorModelRows_ToErrorDays_FromCells()
    {
        var cells = new[]
        {
            Cell(4, "AI_RATE_LIMITED", null, 4, At(4, 1)),
            Cell(3, "AI_TIMEOUT", "m2", 2, At(3, 6)),
            Cell(4, "AI_TIMEOUT", "m2", 1, At(4, 2)),
            Cell(3, "AI_TIMEOUT", "m1", 2, At(3, 4)),
            Cell(4, "AI_FAILED", "m1", 1, At(4, 0, 30)),
        };

        Assert.Equal(
            [
                new AiUsageErrorRowDto("AI_TIMEOUT", 5, At(4, 2), "m2"),
                new AiUsageErrorRowDto("AI_RATE_LIMITED", 4, At(4, 1), null),
                new AiUsageErrorRowDto("AI_FAILED", 1, At(4, 0, 30), "m1"),
            ],
            AiUsageAggregates.ToErrorRows(cells));
        Assert.Equal(
            [new AiUsageErrorModelRowDto(null, 4), new("m1", 3), new("m2", 3)],
            AiUsageAggregates.ToErrorModelRows(cells));

        var days = AiUsageAggregates.ToErrorDays(cells);
        Assert.Equal([new DateOnly(2026, 12, 3), new DateOnly(2026, 12, 4)], days.Select(d => d.Date));
        Assert.Equal([new AiUsageErrorRowDto("AI_TIMEOUT", 4, At(3, 6), "m1")], days[0].ByCode);
        Assert.Equal([new AiUsageErrorModelRowDto("m1", 2), new("m2", 2)], days[0].ByModel);
        Assert.Equal(
            [
                new AiUsageErrorRowDto("AI_RATE_LIMITED", 4, At(4, 1), null),
                new AiUsageErrorRowDto("AI_FAILED", 1, At(4, 0, 30), "m1"),
                new AiUsageErrorRowDto("AI_TIMEOUT", 1, At(4, 2), "m2"),
            ],
            days[1].ByCode);
        Assert.Equal([new AiUsageErrorModelRowDto(null, 4), new("m1", 1), new("m2", 1)], days[1].ByModel);
    }

    [Fact]
    public void ToErrorRows_TopModelTie_OrdinalThenNullLast()
    {
        var first = AiUsageAggregates.ToErrorRows(
        [
            Cell(4, "AI_TIMEOUT", "m2", 2, At(4, 1)),
            Cell(4, "AI_TIMEOUT", "m1", 2, At(4, 1)),
            Cell(4, "AI_TIMEOUT", null, 2, At(4, 1)),
        ]);
        var second = AiUsageAggregates.ToErrorRows(
        [
            Cell(4, "AI_TIMEOUT", null, 2, At(4, 1)),
            Cell(4, "AI_TIMEOUT", "m9", 2, At(4, 1)),
        ]);

        Assert.Equal("m1", first.Single().TopModel);
        Assert.Equal("m9", second.Single().TopModel);
    }
}
