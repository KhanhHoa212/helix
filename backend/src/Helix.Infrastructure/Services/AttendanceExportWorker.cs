using Helix.Application.Contracts.Services;
using Helix.Application.Features.Attendance.Exports;
using Helix.Domain.Entities;
using Helix.Infrastructure.Persistence;
using MediatR;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace Helix.Infrastructure.Services;

public sealed class AttendanceExportWorker(
    IServiceScopeFactory scopes,
    ILogger<AttendanceExportWorker> logger,
    WorkerHeartbeat? heartbeat = null) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                await ProcessNextAsync(stoppingToken);
                heartbeat?.Completed(WorkerHeartbeat.AttendanceExport);
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested) { break; }
            catch (Exception e)
            {
                heartbeat?.Failed(WorkerHeartbeat.AttendanceExport, e);
                logger.LogError(e, "Attendance export worker iteration failed.");
            }
            try { await Task.Delay(TimeSpan.FromSeconds(3), stoppingToken); }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested) { break; }
        }
    }

    private async Task ProcessNextAsync(CancellationToken token)
    {
        await using var scope = scopes.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
        var now = new DateTimeOffset(DateTime.SpecifyKind(scope.ServiceProvider.GetRequiredService<IDateTimeService>().UtcNow, DateTimeKind.Utc));
        var stale = await db.AttendanceExports.AsNoTracking().Where(e => e.Status == "Processing" && e.ProcessingStartedAt < now.AddMinutes(-10))
            .OrderBy(e => e.Id).Take(20).ToListAsync(token);
        foreach (var e in stale) await FailClaimAsync(db, e, "Interrupted", now, token);
        var job = await db.AttendanceExports.AsNoTracking().Where(e => e.Status == "Queued")
            .OrderBy(e => e.CreatedAt).ThenBy(e => e.Id).FirstOrDefaultAsync(token);
        if (job is null) return;
        var key = scope.ServiceProvider.GetRequiredService<IFileStorageService>().GenerateStorageKey($"attendance-{job.Id}.csv");
        var claimed = await db.AttendanceExports.Where(e => e.Id == job.Id && e.Status == "Queued")
            .ExecuteUpdateAsync(u => u.SetProperty(e => e.Status, "Processing").SetProperty(e => e.ProcessingStartedAt, now)
                .SetProperty(e => e.StorageKey, key).SetProperty(e => e.UpdatedAt, now), token);
        if (claimed == 0) return;
        // Persist the unique output key before uploading. A crashed writer always has a cleanup record.
        job = await db.AttendanceExports.AsNoTracking().SingleAsync(e => e.Id == job.Id, token);
        using var deadline = CancellationTokenSource.CreateLinkedTokenSource(token);
        deadline.CancelAfter(TimeSpan.FromMinutes(5));
        try { await scope.ServiceProvider.GetRequiredService<ISender>().Send(new ProcessAttendanceExportCommand(job.Id, job.UpdatedAt), deadline.Token); }
        catch (OperationCanceledException) when (token.IsCancellationRequested) { throw; }
        catch (Exception e)
        {
            logger.LogWarning("Attendance export {ExportId} failed ({ErrorType}).", job.Id, e.GetType().Name);
            db.DiscardTrackedChanges();
            await FailClaimAsync(db, job, e is Helix.Application.Common.Exceptions.ForbiddenAccessException ? "AccessChanged"
                : e is Helix.Application.Common.Exceptions.ConflictException ? "TooManyRows" : "ProcessingFailed", now, token);
        }
    }

    private static async Task FailClaimAsync(ApplicationDbContext db, AttendanceExport claim, string failure, DateTimeOffset now, CancellationToken token)
    {
        var version = now > claim.UpdatedAt ? now : claim.UpdatedAt.AddTicks(10);
        await db.ExecuteInTransactionAsync(async locked =>
        {
            var changed = await db.AttendanceExports.Where(e => e.Id == claim.Id && e.Status == "Processing" && e.UpdatedAt == claim.UpdatedAt)
                .ExecuteUpdateAsync(u => u.SetProperty(e => e.Status, "Failed").SetProperty(e => e.FailureCode, failure)
                    .SetProperty(e => e.UpdatedAt, version), locked);
            if (changed != 0 && !string.IsNullOrWhiteSpace(claim.StorageKey))
            {
                db.AssignmentFileDeletions.Add(new() { StorageKey = claim.StorageKey, RetryAt = now.AddMinutes(15) });
                await db.SaveChangesAsync(locked);
            }
        }, token);
    }
}
