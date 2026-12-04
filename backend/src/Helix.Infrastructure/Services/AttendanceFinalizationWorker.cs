using Helix.Application.Features.Attendance.Commands.FinalizeAttendance;
using MediatR;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace Helix.Infrastructure.Services;

public class AttendanceFinalizationWorker(
    IServiceScopeFactory scopes,
    ILogger<AttendanceFinalizationWorker> logger,
    WorkerHeartbeat? heartbeat = null) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        long afterSessionId = 0;
        while (!stoppingToken.IsCancellationRequested)
        {
            var delay = TimeSpan.FromSeconds(30);
            try
            {
                await using var scope = scopes.CreateAsyncScope();
                var result = await scope.ServiceProvider.GetRequiredService<ISender>()
                    .Send(new FinalizeAttendanceCommand(afterSessionId), stoppingToken);
                afterSessionId = result.LastSessionId;
                // Drain a catch-up scan promptly; idle/error retries stay slower.
                if (afterSessionId != 0) delay = TimeSpan.FromSeconds(1);
                heartbeat?.Completed(WorkerHeartbeat.AttendanceFinalization);
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested) { break; }
            catch (Exception exception)
            {
                heartbeat?.Failed(WorkerHeartbeat.AttendanceFinalization, exception);
                logger.LogError("Attendance finalization failed ({ErrorType}); the batch will retry.", exception.GetType().Name);
            }
            try { await Task.Delay(delay, stoppingToken); }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested) { break; }
        }
    }
}
