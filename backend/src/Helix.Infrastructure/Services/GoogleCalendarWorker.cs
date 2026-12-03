using Helix.Application.Contracts.Services;
using Helix.Infrastructure.Options;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace Helix.Infrastructure.Services;

public sealed class GoogleCalendarWorker(
    IServiceScopeFactory scopes,
    GoogleCalendarOptions options,
    ILogger<GoogleCalendarWorker> logger,
    WorkerHeartbeat? heartbeat = null) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        if (!options.Available) return;
        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                await using var scope = scopes.CreateAsyncScope();
                var more = await scope.ServiceProvider.GetRequiredService<IGoogleCalendarService>().RunNextAsync(stoppingToken);
                heartbeat?.Completed(WorkerHeartbeat.GoogleCalendar);
                if (more) continue;
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested) { break; }
            catch (Exception e)
            {
                heartbeat?.Failed(WorkerHeartbeat.GoogleCalendar, e);
                logger.LogWarning("Calendar worker deferred ({ErrorType}).", e.GetType().Name);
            }
            try { await Task.Delay(TimeSpan.FromSeconds(2), stoppingToken); }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested) { break; }
        }
    }
}
