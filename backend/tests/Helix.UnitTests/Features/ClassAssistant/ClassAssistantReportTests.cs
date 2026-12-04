using System.Reflection;
using Helix.Application.Common.Exceptions;
using Helix.Application.Features.ClassAssistant.Queries.GetReport;
using Helix.Application.Features.ClassAssistant.Queries.GetReportUsers;
using Helix.Domain.Entities;
using Helix.Domain.Enums;

namespace Helix.UnitTests.Features.ClassAssistant;

public class ClassAssistantReportTests
{
    // The test clock is 2026-01-01 00:00 UTC, which is 07:00 on 2026-01-01 in Vietnam.
    private static GetClassAssistantReportQueryHandler Handler(AssistantTestContext t) => new(t.Db, t.CurrentUser, t.Clock);

    private static GetClassAssistantUserUsageQueryHandler UsersHandler(AssistantTestContext t) => new(t.Db, t.CurrentUser, t.Clock);

    private static AssistantConversation Conversation(AssistantTestContext t, long id, DateTimeOffset createdAt, long userId = 100)
    {
        var conversation = t.Conversation(id, userId: userId);
        conversation.CreatedAt = createdAt;
        conversation.LastMessageAt = createdAt;
        return conversation;
    }

    private static AssistantTurnMetric Metric(AssistantTestContext t, DateTimeOffset at, AssistantTurnPath path = AssistantTurnPath.Agent,
        string? model = "m1", string? prompt = "p1", bool ok = true, string? error = null, int latency = 1000, int? input = 10,
        int? output = 5, short? hops = null, bool fallback = false, long conversationId = 1)
    {
        var conversation = t.Conversations.FirstOrDefault(c => c.Id == conversationId) ?? t.Conversation(conversationId, userId: 100);
        var metric = new AssistantTurnMetric
        {
            Id = t.Metrics.Count + 1, ConversationId = conversationId, Conversation = conversation, OccurredAt = at, Path = path,
            Model = model, PromptVersion = prompt, Succeeded = ok, ErrorCode = error, InputTokens = input, OutputTokens = output,
            LatencyMs = latency, ToolHops = hops, UsedFallbackModel = fallback
        };
        t.Metrics.Add(metric);
        return metric;
    }

    [Fact]
    public async Task Report_WhenCallerIsCoordinator_ThrowsForbidden()
    {
        var t = new AssistantTestContext(UserRole.Coordinator);

        await Assert.ThrowsAsync<ForbiddenAccessException>(() => Handler(t).Handle(new GetClassAssistantReportQuery(), default));
        await Assert.ThrowsAsync<ForbiddenAccessException>(() => UsersHandler(t).Handle(new GetClassAssistantUserUsageQuery(), default));
    }

    [Fact]
    public async Task Report_DailySeries_HasOnePointPerLocalDayIncludingEmptyOnes()
    {
        var t = new AssistantTestContext(UserRole.Admin);
        // 17:30 UTC on 2025-12-31 is 00:30 on 2026-01-01 in Vietnam: it belongs to the first of January.
        var c1 = Conversation(t, 1, new DateTimeOffset(2025, 12, 31, 17, 30, 0, TimeSpan.Zero));
        c1.ProgramCreatedAt = c1.CreatedAt;
        var c2 = Conversation(t, 2, new DateTimeOffset(2025, 12, 30, 5, 0, 0, TimeSpan.Zero));
        c2.ClassCreatedAt = new DateTimeOffset(2025, 12, 30, 6, 0, 0, TimeSpan.Zero);
        Metric(t, new DateTimeOffset(2025, 12, 30, 5, 1, 0, TimeSpan.Zero));
        Metric(t, new DateTimeOffset(2025, 12, 30, 5, 2, 0, TimeSpan.Zero), ok: false, error: "ASSISTANT_AI_TIMEOUT");

        var report = await Handler(t).Handle(new GetClassAssistantReportQuery(7), default);

        Assert.Equal(7, report.Daily.Count);
        Assert.Equal(new DateOnly(2025, 12, 26), report.Daily[0].Date);
        Assert.Equal(new DateOnly(2026, 1, 1), report.Daily[^1].Date);
        Assert.All(report.Daily.Skip(1).Zip(report.Daily), pair => Assert.Equal(pair.Second.Date.AddDays(1), pair.First.Date));
        var dec30 = report.Daily.Single(d => d.Date == new DateOnly(2025, 12, 30));
        Assert.Equal(1, dec30.ConversationsStarted);
        Assert.Equal(1, dec30.ClassesCreated);
        Assert.Equal(2, dec30.Turns);
        Assert.Equal(1, dec30.FailedTurns);
        var jan1 = report.Daily[^1];
        Assert.Equal(1, jan1.ConversationsStarted);
        Assert.Equal(1, jan1.ProgramsCreated);
        Assert.Equal(0, jan1.Turns);
        Assert.Equal(5, report.Daily.Count(d => d.ConversationsStarted == 0 && d.Turns == 0 && d.ProgramsCreated == 0));
    }

    [Fact]
    public async Task Report_SummaryAndPreviousPeriod_AreComputedFromTheirOwnWindow()
    {
        var t = new AssistantTestContext(UserRole.Admin);
        // 7 local days: 2025-12-26 .. 2026-01-01. The previous window is 2025-12-19 .. 2025-12-25.
        var now = Conversation(t, 1, t.Now.AddDays(-1));
        now.ClassCreatedAt = now.CreatedAt;
        now.ThumbsUpCount = 3;
        now.ThumbsDownCount = 1;
        Conversation(t, 2, t.Now.AddDays(-2));
        var before = Conversation(t, 3, t.Now.AddDays(-9));
        before.AiErrorCount = 2;
        before.AssistantMessageCount = 2;
        Conversation(t, 4, t.Now.AddDays(-20));

        var report = await Handler(t).Handle(new GetClassAssistantReportQuery(7), default);

        Assert.Equal(2, report.Summary.Conversations);
        Assert.Equal(1, report.Summary.ClassesCreated);
        Assert.Equal(1, report.Previous.Conversations);
        Assert.Equal(2, report.Previous.AiErrors);
        Assert.Equal(3, report.Feedback.ThumbsUp);
        Assert.Equal(1, report.Feedback.ThumbsDown);
        Assert.Equal(0.75, report.Feedback.PositiveRate);
    }

    [Fact]
    public async Task Report_ByModel_GroupsAndComputesRatesLatencyAndTokens()
    {
        var t = new AssistantTestContext(UserRole.Admin);
        var at = t.Now.AddHours(-3);
        // Agent / m1 / p1: 4 turns, 3 ok with latencies 1, 2, 3 seconds; the failed one must not count toward latency.
        Metric(t, at, latency: 1000, hops: 2, input: 100, output: 10);
        Metric(t, at, latency: 2000, hops: 4, input: 100, output: 10, fallback: true);
        Metric(t, at, latency: 3000, hops: 3, input: 100, output: 10);
        Metric(t, at, ok: false, error: "ASSISTANT_AI_FAILED", latency: 60000, hops: 1, input: null, output: null);
        // Interpreter / m2 / p2: 1 turn.
        Metric(t, at, AssistantTurnPath.Interpreter, "m2", "p2", latency: 500, input: 7, output: 3);

        var report = await Handler(t).Handle(new GetClassAssistantReportQuery(7), default);

        Assert.Equal(2, report.ByModel.Count);
        var agent = report.ByModel[0];
        Assert.Equal(AssistantTurnPath.Agent, agent.Path);
        Assert.Equal("m1", agent.Model);
        Assert.Equal("p1", agent.PromptVersion);
        Assert.Equal(4, agent.Turns);
        Assert.Equal(3, agent.Succeeded);
        Assert.Equal(0.75, agent.SuccessRate);
        Assert.Equal(2.0, agent.AverageLatencySeconds);
        Assert.Equal(3.0, agent.P95LatencySeconds);
        Assert.Equal(300, agent.InputTokens);
        Assert.Equal(30, agent.OutputTokens);
        Assert.Equal(2.5, agent.AverageToolHops);
        Assert.Equal(1, agent.FallbackModelTurns);
        var interpreter = report.ByModel[1];
        Assert.Equal(AssistantTurnPath.Interpreter, interpreter.Path);
        Assert.Null(interpreter.AverageToolHops);
        Assert.Equal(0.5, interpreter.AverageLatencySeconds);
    }

    [Fact]
    public async Task Report_ByModel_WhenEveryTurnFailed_HasNoLatency()
    {
        var t = new AssistantTestContext(UserRole.Admin);
        Metric(t, t.Now.AddHours(-1), ok: false, error: "ASSISTANT_AI_FAILED");

        var report = await Handler(t).Handle(new GetClassAssistantReportQuery(7), default);

        var row = Assert.Single(report.ByModel);
        Assert.Equal(0, row.SuccessRate);
        Assert.Null(row.AverageLatencySeconds);
        Assert.Null(row.P95LatencySeconds);
    }

    [Theory]
    [InlineData(1, 1)]
    [InlineData(20, 19)]
    [InlineData(21, 20)]
    [InlineData(100, 95)]
    public void Percentile95_UsesNearestRank(int count, int expectedValue) =>
        Assert.Equal(expectedValue, GetClassAssistantReportQueryHandler.Percentile95(Enumerable.Range(1, count).ToList()));

    [Fact]
    public void StartOfLocalDay_ReturnsUtcOffset_SoNpgsqlCanWriteIt()
    {
        var start = GetClassAssistantReportQueryHandler.StartOfLocalDay(new DateOnly(2026, 12, 3));

        Assert.Equal(TimeSpan.Zero, start.Offset);
        Assert.Equal(new DateTimeOffset(2026, 12, 2, 17, 0, 0, TimeSpan.Zero), start);
    }

    [Fact]
    public async Task Report_Errors_CountPerCodeForFailedTurnsOnly()
    {
        var t = new AssistantTestContext(UserRole.Admin);
        var at = t.Now.AddHours(-1);
        Metric(t, at, ok: false, error: "ASSISTANT_AI_TIMEOUT");
        Metric(t, at, ok: false, error: "ASSISTANT_AI_FAILED");
        Metric(t, at, ok: false, error: "ASSISTANT_AI_TIMEOUT");
        Metric(t, at, ok: false, error: null);
        Metric(t, at, ok: true);
        Metric(t, t.Now.AddDays(-30), ok: false, error: "ASSISTANT_AI_INVALID_RESULT");

        var report = await Handler(t).Handle(new GetClassAssistantReportQuery(7), default);

        Assert.Equal([("ASSISTANT_AI_TIMEOUT", 2), ("ASSISTANT_AI_FAILED", 2)],
            report.Errors.Select(e => (e.ErrorCode, e.Count)).OrderByDescending(e => e.Count).ThenByDescending(e => e.ErrorCode).ToList());
        Assert.Equal(2, report.Errors.Count);
        Assert.DoesNotContain(report.Errors, e => e.ErrorCode == "ASSISTANT_AI_INVALID_RESULT");
    }

    [Fact]
    public async Task Report_MetricsSince_IsTheEarliestRowOrNull()
    {
        var t = new AssistantTestContext(UserRole.Admin);

        Assert.Null((await Handler(t).Handle(new GetClassAssistantReportQuery(7), default)).MetricsSince);

        var earliest = t.Now.AddDays(-200);
        Metric(t, t.Now.AddDays(-1));
        Metric(t, earliest);

        Assert.Equal(earliest, (await Handler(t).Handle(new GetClassAssistantReportQuery(7), default)).MetricsSince);
    }

    [Fact]
    public async Task Users_ListsStartersMostActiveFirstWithCountsAndPaging()
    {
        var t = new AssistantTestContext(UserRole.Admin);
        t.Users.Add(new User { Id = 101, FullName = "Ann", Role = UserRole.Coordinator, Status = UserStatus.Active });
        t.Users.Add(new User { Id = 102, FullName = "Bob", Role = UserRole.Admin, Status = UserStatus.Active });
        t.Users.Add(new User { Id = 103, FullName = "Cy", Role = UserRole.Coordinator, Status = UserStatus.Active });
        var recent = t.Now.AddDays(-1);
        // Ann: 2 conversations, Bob and Cy: 1 each (tie broken by user id); a fourth user only has an old conversation.
        var a1 = Conversation(t, 1, recent, 101);
        a1.ProgramCreatedAt = recent;
        a1.ThumbsUpCount = 2;
        Conversation(t, 2, recent.AddHours(1), 101).ThumbsDownCount = 1;
        Conversation(t, 3, recent, 103);
        Conversation(t, 4, recent, 102);
        Conversation(t, 5, t.Now.AddDays(-60), 104);
        Metric(t, recent, conversationId: 1);
        Metric(t, recent, ok: false, error: "ASSISTANT_AI_FAILED", conversationId: 1);
        Metric(t, recent, conversationId: 4);

        var first = await UsersHandler(t).Handle(new GetClassAssistantUserUsageQuery(7, 1, 2), default);

        Assert.Equal(3, first.TotalCount);
        Assert.Equal(2, first.TotalPages);
        Assert.Equal([101L, 102L], first.Items.Select(i => i.UserId).ToList());
        var ann = first.Items[0];
        Assert.Equal("Ann", ann.FullName);
        Assert.Equal(UserRole.Coordinator, ann.Role);
        Assert.Equal(2, ann.Conversations);
        Assert.Equal(1, ann.ProgramsCreated);
        Assert.Equal(2, ann.Turns);
        Assert.Equal(1, ann.FailedTurns);
        Assert.Equal(2, ann.ThumbsUp);
        Assert.Equal(1, ann.ThumbsDown);
        Assert.Equal(recent.AddHours(1), ann.LastUsedAt);
        Assert.Equal(1, first.Items[1].Turns);

        var second = await UsersHandler(t).Handle(new GetClassAssistantUserUsageQuery(7, 2, 2), default);
        Assert.Equal([103L], second.Items.Select(i => i.UserId).ToList());
        Assert.Equal(0, second.Items[0].Turns);
    }

    [Theory]
    [InlineData(30, 1, 10, true)]
    [InlineData(0, 1, 10, false)]
    [InlineData(366, 1, 10, false)]
    [InlineData(30, 0, 10, false)]
    [InlineData(30, 1, 0, false)]
    [InlineData(30, 1, 101, false)]
    [InlineData(30, 1, 100, true)]
    public void UsersValidator_EnforcesDaysAndPaging(int days, int page, int size, bool valid) =>
        Assert.Equal(valid, new GetClassAssistantUserUsageQueryValidator().Validate(new GetClassAssistantUserUsageQuery(days, page, size)).IsValid);

    [Theory]
    [InlineData(0, false)]
    [InlineData(1, true)]
    [InlineData(365, true)]
    [InlineData(366, false)]
    public void ReportValidator_DaysMustBeBetween1And365(int days, bool valid) =>
        Assert.Equal(valid, new GetClassAssistantReportQueryValidator().Validate(new GetClassAssistantReportQuery(days)).IsValid);

    [Fact]
    public void ReportDtos_CarryNoContentFields()
    {
        // The report is built from counters and metrics. None of these types may ever expose text a user typed or the model wrote.
        var forbidden = new[] { "Content", "Title", "Text", "Message", "Draft", "Payload", "Reply", "Prompt", "Name" };
        var types = new[]
        {
            typeof(ClassAssistantReportDto), typeof(ClassAssistantDailyPointDto), typeof(ClassAssistantModelRowDto),
            typeof(ClassAssistantErrorRowDto), typeof(ClassAssistantFeedbackDto), typeof(ClassAssistantUserUsageDto),
            typeof(Helix.Application.Features.ClassAssistant.Queries.GetStats.ClassAssistantStatsDto)
        };

        foreach (var type in types)
            foreach (var property in type.GetProperties(BindingFlags.Public | BindingFlags.Instance))
            {
                // PromptVersion is a code constant and FullName is the person's account name, both allowed by design.
                if (property.Name is "PromptVersion" or "FullName") continue;
                Assert.DoesNotContain(forbidden, word => property.Name.Contains(word, StringComparison.Ordinal));
            }
    }
}
