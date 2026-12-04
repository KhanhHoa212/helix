using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.ClassAssistant.Common;
using Helix.Infrastructure.Options;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace Helix.Infrastructure.Services;

/// <summary>
/// Removes the content of assistant conversations whose last message is older than
/// <see cref="AssistantOptions.RetentionDays"/>, hourly and in small batches. The summary row and its counters stay, so
/// the admin statistics do not change. Safe on several instances: a purged conversation is never picked again.
/// </summary>
public sealed class AssistantConversationRetentionWorker(
    IServiceScopeFactory scopes, IOptions<AssistantOptions> options, ILogger<AssistantConversationRetentionWorker> logger,
    WorkerHeartbeat? heartbeat = null)
    : BackgroundService
{
    private const int BatchSize = 100;
    private static readonly TimeSpan Interval = TimeSpan.FromHours(1);

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                await PurgeAsync(stoppingToken);
                heartbeat?.Completed(WorkerHeartbeat.AssistantRetention);
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested) { break; }
            catch (Exception exception)
            {
                logger.LogError("Assistant conversation retention failed ({ErrorType}); it will retry.", exception.GetType().Name);
                heartbeat?.Failed(WorkerHeartbeat.AssistantRetention, exception);
            }

            try { await Task.Delay(Interval, stoppingToken); }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested) { break; }
        }
    }

    internal async Task<int> PurgeAsync(CancellationToken cancellationToken)
    {
        await using var scope = scopes.CreateAsyncScope();
        var context = scope.ServiceProvider.GetRequiredService<IApplicationDbContext>();
        var clock = scope.ServiceProvider.GetRequiredService<IDateTimeService>();
        var now = new DateTimeOffset(clock.UtcNow);
        var cutoff = now - TimeSpan.FromDays(Math.Max(1, options.Value.RetentionDays));

        var total = 0;
        long afterId = 0;
        long retryIndividuallyThrough = 0;
        while (!cancellationToken.IsCancellationRequested)
        {
            var size = afterId < retryIndividuallyThrough ? 1 : BatchSize;
            var batch = await context.AssistantConversations
                .Where(c => c.Id > afterId && c.ContentPurgedAt == null && c.LastMessageAt < cutoff)
                .OrderBy(c => c.Id).Take(size).ToListAsync(cancellationToken);
            if (batch.Count == 0) break;

            var ids = batch.Select(c => c.Id).ToList();
            // Messages come from one separate query for the whole batch, not one per conversation.
            var messages = await context.AssistantMessages.Where(m => ids.Contains(m.ConversationId)).ToListAsync(cancellationToken);
            foreach (var conversation in batch)
                ClassAssistantContentPurge.Apply(context, conversation,
                    messages.Where(m => m.ConversationId == conversation.Id).ToList(), now, markDeleted: false);
            try
            {
                await context.SaveChangesAsync(cancellationToken);
                total += batch.Count;
            }
            catch (DbUpdateConcurrencyException)
            {
                context.DiscardTrackedChanges();
                if (batch.Count > 1)
                {
                    // Reread eligibility after rollback and isolate any conversation still changing.
                    retryIndividuallyThrough = batch[^1].Id;
                    continue;
                }
            }
            afterId = batch[^1].Id;
            if (batch.Count < size) break;
        }

        if (total > 0)
            logger.LogInformation("Purged the content of {Count} expired assistant conversations.", total);
        return total;
    }
}
