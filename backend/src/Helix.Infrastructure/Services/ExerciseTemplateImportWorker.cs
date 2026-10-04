using Helix.Application.Features.ExerciseTemplates.Commands.ProcessExerciseTemplateImport;
using Helix.Infrastructure.Persistence;
using MediatR;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace Helix.Infrastructure.Services;

public class ExerciseTemplateImportWorker(
    IServiceScopeFactory scopes,
    ILogger<ExerciseTemplateImportWorker> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                await ProcessNextAsync(stoppingToken);
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                break;
            }
            catch (Exception ex)
            {
                logger.LogError(ex, "Exercise template import worker iteration failed.");
            }

            try
            {
                await Task.Delay(TimeSpan.FromSeconds(5), stoppingToken);
            }
            catch (OperationCanceledException)
            {
                break;
            }
        }
    }

    private async Task ProcessNextAsync(CancellationToken cancellationToken)
    {
        await using var scope = scopes.CreateAsyncScope();
        var context = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();

        // 1. Recover expired leases (> 15 minutes)
        var expired = DateTimeOffset.UtcNow.AddMinutes(-15);
        await context.ExerciseTemplates
            .Where(t => t.Status == "processing" && t.ProcessingStartedAt < expired)
            .ExecuteUpdateAsync(update => update
                .SetProperty(t => t.Status, "failed")
                .SetProperty(t => t.Failure, "Processing was interrupted. Retry the import.")
                .SetProperty(t => t.UpdatedAt, DateTimeOffset.UtcNow), cancellationToken);

        // 2. Claim next queued job
        var job = await context.ExerciseTemplates
            .Where(t => t.Status == "queued")
            .OrderBy(t => t.CreatedAt).ThenBy(t => t.Id)
            .FirstOrDefaultAsync(cancellationToken);

        if (job is null) return;

        job.Status = "processing";
        job.ProcessingStartedAt = DateTimeOffset.UtcNow;
        // UpdatedAt is the concurrency token: changing only Status lets two
        // workers both save the same claim successfully.
        job.UpdatedAt = job.ProcessingStartedAt.Value;

        try
        {
            await context.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateConcurrencyException)
        {
            return; // Claimed by another instance
        }

        await scope.ServiceProvider.GetRequiredService<IMediator>()
            .Send(new ProcessExerciseTemplateImportCommand(job.Id), cancellationToken);
    }
}
