using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace Helix.Infrastructure.Services;

/// <summary>
/// Keeps refresh_tokens bounded: every login and rotation adds a row, so rows of sessions that
/// ended (past <see cref="AuthSessionPolicy.MaxSessionLifetime"/> plus a grace period) are
/// deleted in small batches. Rows of a session that can still refresh are never touched, so
/// replay detection keeps working. Safe on several instances: each DELETE is independent.
/// </summary>
public sealed class RefreshTokenCleanupWorker(
    IServiceScopeFactory scopes,
    ILogger<RefreshTokenCleanupWorker> logger,
    WorkerHeartbeat? heartbeat = null)
    : BackgroundService
{
    private const int BatchSize = 1000;
    private static readonly TimeSpan Interval = TimeSpan.FromHours(1);

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                await PurgeAsync(stoppingToken);
                heartbeat?.Completed(WorkerHeartbeat.SessionCleanup);
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested) { break; }
            catch (Exception exception)
            {
                heartbeat?.Failed(WorkerHeartbeat.SessionCleanup, exception);
                logger.LogError("Refresh-token cleanup failed ({ErrorType}); it will retry.", exception.GetType().Name);
            }

            try { await Task.Delay(Interval, stoppingToken); }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested) { break; }
        }
    }

    internal async Task<int> PurgeAsync(CancellationToken cancellationToken)
    {
        await using var scope = scopes.CreateAsyncScope();
        var context = scope.ServiceProvider.GetRequiredService<IApplicationDbContext>();
        var cutoff = DateTimeOffset.UtcNow - AuthSessionPolicy.PurgeGracePeriod;

        var total = 0;
        int deleted;
        do
        {
            // Short statements keep locks and WAL bursts small on a large backlog.
            deleted = await context.PurgeEndedRefreshSessionsAsync(cutoff, BatchSize, cancellationToken);
            total += deleted;
        } while (deleted == BatchSize && !cancellationToken.IsCancellationRequested);

        if (total > 0)
            logger.LogInformation("Purged {Count} refresh-token rows of ended sessions.", total);
        return total;
    }
}
