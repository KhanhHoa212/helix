using Helix.Application.Contracts.Services;
using Helix.Application.Features.Exercises;
using Helix.Application.Features.Exercises.Commands.ProcessExerciseImport;
using MediatR;
using Helix.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace Helix.Infrastructure.Services;

public class ExerciseImportWorker(IServiceScopeFactory scopes,
    IExerciseImportQueueNotifier notifier,
    ILogger<ExerciseImportWorker> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        // Native Word imports do not depend on OCR installation. PDF admission checks OCR availability.
        while (!stoppingToken.IsCancellationRequested)
        {
            try { await ProcessNextAsync(stoppingToken); }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested) { break; }
            catch (Exception exception) { logger.LogError(exception, "Exercise import worker iteration failed."); }
            try { await notifier.WaitForNotificationAsync(TimeSpan.FromSeconds(5), stoppingToken); }
            catch (OperationCanceledException) { break; }
        }
    }

    private async Task ProcessNextAsync(CancellationToken cancellationToken)
    {
        await using var scope = scopes.CreateAsyncScope();
        var context = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
        // A process runs for <= 10 minutes. Expired claims become explicit failures, not endless spinners.
        var expired = DateTimeOffset.UtcNow.AddMinutes(-15);
        await context.AssignmentExercises.Where(e => e.Status == "processing" && e.ProcessingStartedAt < expired)
            .ExecuteUpdateAsync(update => update.SetProperty(e => e.Status, "failed")
                .SetProperty(e => e.Failure, "Processing was interrupted. Retry the import.")
                .SetProperty(e => e.UpdatedAt, DateTimeOffset.UtcNow), cancellationToken);
        var job = await context.AssignmentExercises.Where(e => e.Status == "queued")
            .OrderBy(e => e.CreatedAt).ThenBy(e => e.Id).FirstOrDefaultAsync(cancellationToken);
        if (job is null) return;
        job.Status = "processing";
        job.ProcessingStartedAt = DateTimeOffset.UtcNow;
        try { await context.SaveChangesAsync(cancellationToken); }
        catch (DbUpdateConcurrencyException) { return; } // Claimed by another worker.
        await scope.ServiceProvider.GetRequiredService<IMediator>().Send(new ProcessExerciseImportCommand(job.Id), cancellationToken);
    }
}
