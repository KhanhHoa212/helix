using Helix.Application.Features.Assignments.Commands.ScheduleAssignment;
using Helix.Application.Contracts.Services;
using Helix.Domain.Enums;
using Helix.Infrastructure.Persistence;
using MediatR;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace Helix.Infrastructure.Services;

public sealed class ScheduledAssignmentWorker(
    IServiceScopeFactory scopes,
    ILogger<ScheduledAssignmentWorker> logger,
    WorkerHeartbeat? heartbeat = null) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                await using var scan = scopes.CreateAsyncScope();
                var now = new DateTimeOffset(DateTime.SpecifyKind(scan.ServiceProvider.GetRequiredService<IDateTimeService>().UtcNow, DateTimeKind.Utc));
                var ids = await scan.ServiceProvider.GetRequiredService<ApplicationDbContext>().Assignments.AsNoTracking()
                    .Where(a => a.Status == AssignmentStatus.Draft && a.ScheduledPublishAt <= now)
                    .OrderBy(a => a.ScheduledPublishAt).ThenBy(a => a.Id).Select(a => a.Id).Take(20).ToListAsync(stoppingToken);
                foreach (var id in ids)
                {
                    try
                    {
                        await using var work = scopes.CreateAsyncScope();
                        await work.ServiceProvider.GetRequiredService<ISender>().Send(new ProcessScheduledAssignmentCommand(id), stoppingToken);
                    }
                    catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested) { throw; }
                    catch (Exception e) { logger.LogError(e, "Scheduled assignment {AssignmentId} will retry.", id); }
                }
                heartbeat?.Completed(WorkerHeartbeat.ScheduledAssignments);
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested) { break; }
            catch (Exception e)
            {
                heartbeat?.Failed(WorkerHeartbeat.ScheduledAssignments, e);
                logger.LogError(e, "Scheduled assignment scan failed.");
            }
            try { await Task.Delay(TimeSpan.FromSeconds(15), stoppingToken); }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested) { break; }
        }
    }
}
