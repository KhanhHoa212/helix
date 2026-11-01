using Helix.Application.Contracts.Services;
using Helix.Application.Features.Assignments.Commands.DeleteAssignment;
using MediatR;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace Helix.Infrastructure.Services;

public class AssignmentFileDeletionWorker(IServiceScopeFactory scopes, ILogger<AssignmentFileDeletionWorker> logger) : BackgroundService
{
    private DateTimeOffset _lastReconciliation = DateTimeOffset.MinValue;

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                await using var scope = scopes.CreateAsyncScope();
                await scope.ServiceProvider.GetRequiredService<IMediator>().Send(new ProcessAssignmentFileDeletionsCommand(), stoppingToken);

                // Run abandoned log reconciliation every 60 seconds
                if (DateTimeOffset.UtcNow - _lastReconciliation >= TimeSpan.FromMinutes(1))
                {
                    _lastReconciliation = DateTimeOffset.UtcNow;
                    var reconciliation = scope.ServiceProvider.GetRequiredService<IAssetReconciliationService>();
                    await reconciliation.ReconcilePendingOrFailedLogsAsync(stoppingToken);
                    await scope.ServiceProvider.GetRequiredService<Helix.Application.Features.Dashboard.Reports.MonitoringReportService>().Cleanup(stoppingToken);
                }
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested) { break; }
            catch (Exception exception) { logger.LogError("Assignment file cleanup failed ({ErrorType}); it will retry.", exception.GetType().Name); }

            try { await Task.Delay(TimeSpan.FromSeconds(5), stoppingToken); }
            catch (OperationCanceledException) { break; }
        }
    }
}
