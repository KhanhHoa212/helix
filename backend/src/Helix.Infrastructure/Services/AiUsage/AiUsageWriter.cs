using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Domain.Entities;
using Helix.Infrastructure.Options;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace Helix.Infrastructure.Services.AiUsage;

/// <summary>
/// Saves queued usage events in batches (up to 200, or what arrives within the flush interval) away from any AI request.
/// A failed batch is logged and dropped; the writer never stops. Drains what is left on shutdown (bounded to 5 s) and
/// deletes events older than <see cref="AiUsageOptions.RetentionDays"/> (never below 30 days) once a day, only on hosts
/// with background jobs enabled. Saved batches and retention rounds are reported to the worker heartbeat.
/// </summary>
public sealed class AiUsageWriter(
    AiUsageQueue queue, IServiceScopeFactory scopes, IOptions<AiUsageOptions> options, IDateTimeService clock,
    ILogger<AiUsageWriter> logger, TimeSpan? flushInterval = null, TimeSpan? firstRetentionDelay = null,
    WorkerHeartbeat? heartbeat = null) : BackgroundService
{
    private const int BatchSize = 200;
    internal const int MinimumRetentionDays = 30;
    private static readonly TimeSpan DefaultFlushInterval = TimeSpan.FromSeconds(2);
    private static readonly TimeSpan SaveTimeout = TimeSpan.FromSeconds(30);
    private static readonly TimeSpan DrainTimeout = TimeSpan.FromSeconds(5);
    private static readonly TimeSpan FirstRetentionDelay = TimeSpan.FromMinutes(1);
    private static readonly TimeSpan RetentionInterval = TimeSpan.FromHours(24);

    private readonly TimeSpan _flushInterval = flushInterval ?? DefaultFlushInterval;
    private readonly TimeSpan _firstRetentionDelay = firstRetentionDelay ?? FirstRetentionDelay;

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        var retention = options.Value.PurgeEnabled ? RunRetentionAsync(stoppingToken) : Task.CompletedTask;
        try
        {
            await WriteLoopAsync(stoppingToken);
        }
        catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested) { }
        catch (Exception exception)
        {
            logger.LogError("AI usage writer loop failed ({ErrorType}).", exception.GetType().Name);
        }

        await DrainAsync();
        try { await retention; } catch (OperationCanceledException) { }
    }

    private async Task WriteLoopAsync(CancellationToken stoppingToken)
    {
        var reader = queue.Reader;
        while (await reader.WaitToReadAsync(stoppingToken))
        {
            var batch = new List<AiUsageEvent>(BatchSize);
            using var window = CancellationTokenSource.CreateLinkedTokenSource(stoppingToken);
            window.CancelAfter(_flushInterval);
            try
            {
                while (batch.Count < BatchSize)
                {
                    if (reader.TryRead(out var usageEvent)) { batch.Add(usageEvent); continue; }
                    if (!await reader.WaitToReadAsync(window.Token)) break;
                }
            }
            catch (OperationCanceledException)
            {
                // Flush window elapsed, or shutdown: either way the batch read so far is saved.
            }

            await SaveBatchAsync(batch, SaveTimeout);
            if (stoppingToken.IsCancellationRequested) return;
        }
    }

    private async Task DrainAsync()
    {
        using var deadline = new CancellationTokenSource(DrainTimeout);
        var batch = new List<AiUsageEvent>(BatchSize);
        while (!deadline.IsCancellationRequested && queue.Reader.TryRead(out var usageEvent))
        {
            batch.Add(usageEvent);
            if (batch.Count < BatchSize) continue;
            await SaveBatchAsync(batch, deadline.Token);
            batch = new List<AiUsageEvent>(BatchSize);
        }

        if (batch.Count > 0) await SaveBatchAsync(batch, deadline.Token);
    }

    private async Task SaveBatchAsync(List<AiUsageEvent> batch, TimeSpan timeout)
    {
        using var cts = new CancellationTokenSource(timeout);
        await SaveBatchAsync(batch, cts.Token);
    }

    private async Task SaveBatchAsync(List<AiUsageEvent> batch, CancellationToken cancellationToken)
    {
        if (batch.Count > 0)
        {
            try
            {
                await using var scope = scopes.CreateAsyncScope();
                var context = scope.ServiceProvider.GetRequiredService<IApplicationDbContext>();
                context.AiUsageEvents.AddRange(batch);
                await context.SaveChangesAsync(cancellationToken);
                heartbeat?.Completed(WorkerHeartbeat.AiUsage);
            }
            catch (Exception exception)
            {
                heartbeat?.Failed(WorkerHeartbeat.AiUsage, exception);
                logger.LogError("Could not save a batch of {Count} AI usage events ({ErrorType}); the batch is dropped.",
                    batch.Count, exception.GetType().Name);
            }
        }

        var dropped = queue.TakeDroppedCount();
        if (dropped > 0)
            logger.LogWarning("The AI usage queue was full; {Count} events were dropped.", dropped);
    }

    private async Task RunRetentionAsync(CancellationToken stoppingToken)
    {
        try
        {
            await Task.Delay(_firstRetentionDelay, stoppingToken);
            while (!stoppingToken.IsCancellationRequested)
            {
                await PurgeExpiredAsync(stoppingToken);
                await Task.Delay(RetentionInterval, stoppingToken);
            }
        }
        catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested) { }
    }

    /// <summary>Rows older than this are expired; a configured value below <see cref="MinimumRetentionDays"/> is raised to it.</summary>
    internal static DateTimeOffset RetentionCutoff(DateTime utcNow, int retentionDays) =>
        new DateTimeOffset(utcNow, TimeSpan.Zero) - TimeSpan.FromDays(Math.Max(MinimumRetentionDays, retentionDays));

    internal async Task PurgeExpiredAsync(CancellationToken cancellationToken)
    {
        try
        {
            await using var scope = scopes.CreateAsyncScope();
            var context = scope.ServiceProvider.GetRequiredService<IApplicationDbContext>();
            var cutoff = RetentionCutoff(clock.UtcNow, options.Value.RetentionDays);
            var deleted = await context.AiUsageEvents.Where(e => e.OccurredAt < cutoff).ExecuteDeleteAsync(cancellationToken);
            if (deleted > 0) logger.LogInformation("Deleted {Count} expired AI usage events.", deleted);
            heartbeat?.Completed(WorkerHeartbeat.AiUsage);
        }
        catch (Exception exception) when (exception is not OperationCanceledException)
        {
            heartbeat?.Failed(WorkerHeartbeat.AiUsage, exception);
            logger.LogError("AI usage retention failed ({ErrorType}); it will retry tomorrow.", exception.GetType().Name);
        }
    }
}
