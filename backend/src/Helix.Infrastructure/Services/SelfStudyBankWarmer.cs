using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.SelfStudy;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace Helix.Infrastructure.Services;

/// <summary>
/// Keeps <see cref="SelfStudyBankCache"/> warm: reads the bank a few seconds after the API starts and again just before each entry
/// would expire, so a student starting a set never waits for it (it takes about a second on the shared database). It reads only
/// what the cache already holds in this process, one scope and a few queries every <see cref="Interval"/>; a failure is logged
/// and tried again at the next tick, and meanwhile the cache serves what it has. Off with SelfStudy:BankWarmer:Enabled=false.
/// </summary>
internal sealed class SelfStudyBankWarmer(IServiceScopeFactory scopes, ILogger<SelfStudyBankWarmer> logger,
    WorkerHeartbeat? heartbeat = null) : BackgroundService
{
    /// <summary>Shorter than the cache's lifetime, so an entry is replaced before it expires.</summary>
    internal static readonly TimeSpan Interval = SelfStudyBankCache.Lifetime - TimeSpan.FromSeconds(5);

    internal static readonly TimeSpan FirstDelay = TimeSpan.FromSeconds(3);

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        try
        {
            await Task.Delay(FirstDelay, stoppingToken);
            using var timer = new PeriodicTimer(Interval);
            do
            {
                await WarmOnceAsync(stoppingToken);
            }
            while (await timer.WaitForNextTickAsync(stoppingToken));
        }
        catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
        {
            // stopping
        }
    }

    internal async Task WarmOnceAsync(CancellationToken cancellationToken)
    {
        try
        {
            using var scope = scopes.CreateScope();
            // The cache is registered by the application layer; a host without it has nothing to warm.
            if (scope.ServiceProvider.GetService<SelfStudyBankCache>() is not { } cache)
            {
                heartbeat?.Completed(WorkerHeartbeat.SelfStudyBankWarmer);
                return;
            }
            var db = scope.ServiceProvider.GetRequiredService<IApplicationDbContext>();
            // Before the self-study tables exist there is nothing to read.
            if (!await db.HasSelfStudySchemaAsync(cancellationToken))
            {
                heartbeat?.Completed(WorkerHeartbeat.SelfStudyBankWarmer);
                return;
            }
            var watch = System.Diagnostics.Stopwatch.StartNew();
            await cache.WarmAsync(db, cancellationToken);
            logger.LogInformation("Self-study bank cache warmed in {Elapsed} ms.", watch.ElapsedMilliseconds);
            heartbeat?.Completed(WorkerHeartbeat.SelfStudyBankWarmer);
        }
        catch (Exception e) when (e is not OperationCanceledException)
        {
            logger.LogWarning(e, "Warming the self-study bank cache failed; it is tried again at the next tick.");
            heartbeat?.Failed(WorkerHeartbeat.SelfStudyBankWarmer, e);
        }
    }
}
