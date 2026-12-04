using Helix.Application.Contracts.Services;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.Infrastructure.Options;
using Helix.Infrastructure.Services;
using Helix.UnitTests.Features.ClassAssistant;
using Microsoft.EntityFrameworkCore;
using Moq;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;

namespace Helix.UnitTests.Services;

public class AssistantConversationRetentionWorkerTests
{
    private static AssistantConversationRetentionWorker Worker(AssistantTestContext t, int retentionDays = 365)
    {
        var services = new ServiceCollection();
        services.AddSingleton(t.Db);
        services.AddSingleton<IDateTimeService>(t.Clock);
        var provider = services.BuildServiceProvider();
        return new AssistantConversationRetentionWorker(provider.GetRequiredService<IServiceScopeFactory>(),
            Options.Create(new AssistantOptions { RetentionDays = retentionDays }),
            NullLogger<AssistantConversationRetentionWorker>.Instance);
    }

    [Fact]
    public async Task PurgeAsync_PurgesOnlyExpiredConversations()
    {
        var t = new AssistantTestContext();
        var expired = Enumerable.Range(1, 3).Select(i => t.Conversation(i)).ToList();
        foreach (var conversation in expired)
        {
            conversation.LastMessageAt = t.Now.AddDays(-366);
            conversation.Title = "old";
            conversation.CurrentDraftJson = "{}";
            conversation.UserMessageCount = 4;
            t.Message(conversation, conversation.Id * 10, AssistantMessageRole.User, AssistantMessageKind.Text, "x");
        }
        var recent = t.Conversation(4);
        recent.LastMessageAt = t.Now.AddDays(-10);
        recent.Title = "keep";
        var recentMessage = t.Message(recent, 40, AssistantMessageRole.User, AssistantMessageKind.Text, "y");

        var purged = await Worker(t).PurgeAsync(default);

        Assert.Equal(3, purged);
        Assert.All(expired, conversation =>
        {
            Assert.Equal(t.Now, conversation.ContentPurgedAt);
            Assert.Null(conversation.DeletedAt);
            Assert.Null(conversation.Title);
            Assert.Null(conversation.CurrentDraftJson);
            Assert.Equal(4, conversation.UserMessageCount);
        });
        Assert.Null(recent.ContentPurgedAt);
        Assert.Equal("keep", recent.Title);
        Assert.Equal([recentMessage], t.Messages);
    }

    [Fact]
    public async Task PurgeAsync_WhenBatchRaces_RechecksEligibilityAndPurgesRemainingRows()
    {
        var t = new AssistantTestContext();
        var active = t.Conversation(1);
        var expired = t.Conversation(2);
        active.LastMessageAt = expired.LastMessageAt = t.Now.AddDays(-400);
        t.Context.SetupSequence(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()))
            .ThrowsAsync(new DbUpdateConcurrencyException()).ReturnsAsync(1);
        t.Context.Setup(c => c.DiscardTrackedChanges()).Callback(() =>
        {
            // Simulate rereading the rolled-back batch, including the other writer's new activity.
            active.ContentPurgedAt = expired.ContentPurgedAt = null;
            active.LastMessageAt = t.Now;
        });

        Assert.Equal(1, await Worker(t).PurgeAsync(default));
        Assert.Null(active.ContentPurgedAt);
        Assert.Equal(t.Now, expired.ContentPurgedAt);
    }

    [Fact]
    public async Task PurgeAsync_SkipsConversationsWhoseContentWasAlreadyPurged()
    {
        var t = new AssistantTestContext();
        var done = t.Conversation(1);
        done.LastMessageAt = t.Now.AddDays(-500);
        done.ContentPurgedAt = t.Now.AddDays(-100);

        var purged = await Worker(t).PurgeAsync(default);

        Assert.Equal(0, purged);
        t.VerifySaves(Moq.Times.Never());
    }

    [Fact]
    public async Task PurgeAsync_UsesConfiguredRetentionDays()
    {
        var t = new AssistantTestContext();
        var conversation = t.Conversation(1);
        conversation.LastMessageAt = t.Now.AddDays(-40);

        Assert.Equal(0, await Worker(t, 90).PurgeAsync(default));
        Assert.Equal(1, await Worker(t, 30).PurgeAsync(default));
    }
}
