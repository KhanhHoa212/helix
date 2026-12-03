using Helix.Application.Common.Exceptions;
using Helix.Application.Features.ClassAssistant.Queries.GetStats;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace Helix.UnitTests.Features.ClassAssistant;

public class ClassAssistantStatsTests
{
    private static GetClassAssistantStatsQueryHandler Handler(AssistantTestContext t) => new(t.Db, t.CurrentUser, t.Clock);

    private static AssistantConversation Add(AssistantTestContext t, long id, int ageDays, AssistantConversationStatus status,
        int assistant, int errors, long latency, int up, int down, long tokensIn, long tokensOut, bool purged = false,
        bool program = false, bool course = false, bool? createdClass = null)
    {
        var conversation = t.Conversation(id, userId: 100 + id, status: status);
        conversation.CreatedAt = t.Now.AddDays(-ageDays);
        // A finished conversation in these tests is one that created a class, as it was before programs and courses.
        if (createdClass ?? status == AssistantConversationStatus.Completed) conversation.ClassCreatedAt = conversation.CreatedAt;
        if (program) conversation.ProgramCreatedAt = conversation.CreatedAt;
        if (course) conversation.CourseCreatedAt = conversation.CreatedAt;
        conversation.AssistantMessageCount = assistant;
        conversation.AiErrorCount = errors;
        conversation.LatencyMsTotal = latency;
        conversation.ThumbsUpCount = up;
        conversation.ThumbsDownCount = down;
        conversation.InputTokensTotal = tokensIn;
        conversation.OutputTokensTotal = tokensOut;
        if (purged) { conversation.ContentPurgedAt = t.Now; conversation.DeletedAt = t.Now; }
        return conversation;
    }

    [Fact]
    public async Task GetStats_WhenCallerIsCoordinator_ThrowsForbidden()
    {
        var t = new AssistantTestContext(UserRole.Coordinator);

        await Assert.ThrowsAsync<ForbiddenAccessException>(() => Handler(t).Handle(new GetClassAssistantStatsQuery(), default));
    }

    [Fact]
    public async Task GetStats_CountsPurgedConversationsAndComputesRates()
    {
        var t = new AssistantTestContext(UserRole.Admin);
        // 4 conversations in the last 30 days (one purged), 2 completed; the 5th is outside the window.
        Add(t, 1, 1, AssistantConversationStatus.Completed, assistant: 2, errors: 0, latency: 3000, up: 2, down: 0, tokensIn: 100, tokensOut: 10);
        Add(t, 2, 5, AssistantConversationStatus.Completed, assistant: 2, errors: 1, latency: 3000, up: 1, down: 1, tokensIn: 200, tokensOut: 20, purged: true);
        Add(t, 3, 10, AssistantConversationStatus.Drafting, assistant: 0, errors: 0, latency: 0, up: 0, down: 0, tokensIn: 0, tokensOut: 0);
        Add(t, 4, 20, AssistantConversationStatus.Drafting, assistant: 0, errors: 0, latency: 0, up: 0, down: 0, tokensIn: 0, tokensOut: 0);
        Add(t, 5, 90, AssistantConversationStatus.Completed, assistant: 9, errors: 0, latency: 99999, up: 9, down: 9, tokensIn: 9999, tokensOut: 9999);

        var stats = await Handler(t).Handle(new GetClassAssistantStatsQuery(30), default);

        Assert.Equal(30, stats.Days);
        Assert.Equal(4, stats.Conversations);
        Assert.Equal(2, stats.ClassesCreated);
        Assert.Equal(0.5, stats.CompletionRate);
        // 6000 ms over (4 assistant messages - 1 error) = 3 successful turns -> 2.0 seconds.
        Assert.Equal(2.0, stats.AverageResponseSeconds);
        Assert.Equal(1, stats.AiErrors);
        Assert.Equal(300, stats.InputTokens);
        Assert.Equal(30, stats.OutputTokens);
        Assert.Equal(3, stats.ThumbsUp);
        Assert.Equal(1, stats.ThumbsDown);
        Assert.Equal(0.75, stats.PositiveRate);
    }

    [Fact]
    public async Task Stats_CountsProgramsCoursesClassesFromTimestamps()
    {
        var t = new AssistantTestContext(UserRole.Admin);
        Add(t, 1, 1, AssistantConversationStatus.Completed, 0, 0, 0, 0, 0, 0, 0, program: true, course: true, createdClass: true);
        Add(t, 2, 2, AssistantConversationStatus.Completed, 0, 0, 0, 0, 0, 0, 0, program: true, createdClass: false);
        Add(t, 3, 3, AssistantConversationStatus.Drafting, 0, 0, 0, 0, 0, 0, 0, course: true);
        Add(t, 4, 4, AssistantConversationStatus.Drafting, 0, 0, 0, 0, 0, 0, 0);
        Add(t, 5, 90, AssistantConversationStatus.Drafting, 0, 0, 0, 0, 0, 0, 0, program: true, course: true, createdClass: true);

        var stats = await Handler(t).Handle(new GetClassAssistantStatsQuery(30), default);

        Assert.Equal(4, stats.Conversations);
        Assert.Equal(2, stats.ProgramsCreated);
        Assert.Equal(2, stats.CoursesCreated);
        Assert.Equal(1, stats.ClassesCreated);
    }

    [Fact]
    public async Task Stats_WhenCreatedItemsDeleted_CountsStay()
    {
        var t = new AssistantTestContext(UserRole.Admin);
        var conversation = Add(t, 1, 1, AssistantConversationStatus.Completed, 0, 0, 0, 0, 0, 0, 0, program: true, course: true, createdClass: true);
        // The records they made were deleted later: the ids are gone, the moments stay.
        conversation.CreatedProgramId = null;
        conversation.CreatedCourseId = null;
        conversation.CreatedClassId = null;

        var stats = await Handler(t).Handle(new GetClassAssistantStatsQuery(30), default);

        Assert.Equal(1, stats.ProgramsCreated);
        Assert.Equal(1, stats.CoursesCreated);
        Assert.Equal(1, stats.ClassesCreated);
    }

    [Fact]
    public async Task Stats_CompletionRateCountsConversationsThatCreatedAnything()
    {
        var t = new AssistantTestContext(UserRole.Admin);
        // Only a program was made, then the user said no: finished, and it counts as a success.
        Add(t, 1, 1, AssistantConversationStatus.Completed, 0, 0, 0, 0, 0, 0, 0, program: true, createdClass: false);
        Add(t, 2, 2, AssistantConversationStatus.Drafting, 0, 0, 0, 0, 0, 0, 0, course: true);
        Add(t, 3, 3, AssistantConversationStatus.Drafting, 0, 0, 0, 0, 0, 0, 0);
        // Finished without creating anything (said no to the very first question): not a success.
        var noThing = Add(t, 4, 4, AssistantConversationStatus.Drafting, 0, 0, 0, 0, 0, 0, 0);
        noThing.Status = AssistantConversationStatus.Completed;

        var stats = await Handler(t).Handle(new GetClassAssistantStatsQuery(30), default);

        Assert.Equal(4, stats.Conversations);
        Assert.Equal(0.5, stats.CompletionRate);
    }

    [Fact]
    public async Task GetStats_WithNoConversations_ReturnsZerosAndNulls()
    {
        var t = new AssistantTestContext(UserRole.Admin);

        var stats = await Handler(t).Handle(new GetClassAssistantStatsQuery(), default);

        Assert.Equal(0, stats.Conversations);
        Assert.Equal(0, stats.CompletionRate);
        Assert.Null(stats.AverageResponseSeconds);
        Assert.Null(stats.PositiveRate);
        Assert.Equal(0, stats.AiErrors);
        Assert.Equal(0, stats.ProgramsCreated);
        Assert.Equal(0, stats.CoursesCreated);
    }

    [Fact]
    public async Task GetStats_WhenEveryTurnFailed_HasNoAverageResponseTime()
    {
        var t = new AssistantTestContext(UserRole.Admin);
        Add(t, 1, 1, AssistantConversationStatus.Drafting, assistant: 2, errors: 2, latency: 0, up: 0, down: 0, tokensIn: 10, tokensOut: 0);

        var stats = await Handler(t).Handle(new GetClassAssistantStatsQuery(), default);

        Assert.Null(stats.AverageResponseSeconds);
        Assert.Equal(2, stats.AiErrors);
    }

    [Fact]
    public void Totals_TranslatesToOneGroupedSqlQuery()
    {
        // MockQueryable evaluates LINQ in memory, so it cannot show whether EF can translate the aggregate. This builds the
        // real provider's SQL without opening a connection.
        using var db = new ApplicationDbContext(new DbContextOptionsBuilder<ApplicationDbContext>()
            .UseNpgsql("Host=localhost;Database=unused;Username=unused;Password=unused").Options);

        var sql = GetClassAssistantStatsQueryHandler.Totals(db.AssistantConversations.AsNoTracking(), DateTimeOffset.UtcNow.AddDays(-30))
            .ToQueryString();

        Assert.True(sql.Contains("GROUP BY"), sql);
        Assert.True(sql.Contains("FILTER (WHERE"), sql);
        Assert.True(sql.Contains("sum(", StringComparison.OrdinalIgnoreCase), sql);
        Assert.True(sql.Contains("assistant_conversations"), sql);
        Assert.True(sql.Contains("created_at"), sql);
    }

    [Theory]
    [InlineData(0, false)]
    [InlineData(1, true)]
    [InlineData(365, true)]
    [InlineData(366, false)]
    public void Validate_DaysMustBeBetween1And365(int days, bool valid) =>
        Assert.Equal(valid, new GetClassAssistantStatsQueryValidator().Validate(new GetClassAssistantStatsQuery(days)).IsValid);
}
