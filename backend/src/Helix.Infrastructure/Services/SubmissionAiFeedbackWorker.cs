using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.AiFeedback.Commands.EvaluateSubmissionEssayAi;
using MediatR;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace Helix.Infrastructure.Services;

public class SubmissionAiFeedbackWorker(
    IServiceScopeFactory scopes,
    ISubmissionAiFeedbackNotifier notifier,
    ILogger<SubmissionAiFeedbackWorker> logger,
    WorkerHeartbeat? heartbeat = null) : BackgroundService
{
    private readonly string _workerId = $"ai-worker-{Environment.MachineName}-{Guid.NewGuid():N}";
    private static readonly TimeSpan ClaimLease = TimeSpan.FromMinutes(5);
    private const int BatchSize = 1;

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                await ProcessPendingSubmissionsAsync(stoppingToken);
                heartbeat?.Completed(WorkerHeartbeat.AiFeedback);
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                break;
            }
            catch (Exception ex)
            {
                heartbeat?.Failed(WorkerHeartbeat.AiFeedback, ex);
                logger.LogError(ex, "Unexpected error in submission AI feedback worker loop.");
            }

            try
            {
                await notifier.WaitForNotificationAsync(TimeSpan.FromSeconds(10), stoppingToken);
            }
            catch (OperationCanceledException)
            {
                break;
            }
        }
    }

    private async Task ProcessPendingSubmissionsAsync(CancellationToken cancellationToken)
    {
        // Process one claimed submission at a time until no more pending work is found,
        // avoiding long batch queuing delays that could cause downstream claim leases to expire.
        while (!cancellationToken.IsCancellationRequested)
        {
            await using var scope = scopes.CreateAsyncScope();
            var context = scope.ServiceProvider.GetRequiredService<IApplicationDbContext>();

            var claimedSubmissionIds = await context.ClaimPendingSubmissionAiFeedbacksAsync(
                _workerId, BatchSize, ClaimLease, DateTimeOffset.UtcNow, cancellationToken);

            if (claimedSubmissionIds.Count == 0)
            {
                break;
            }

            var submissionId = claimedSubmissionIds[0];
            var mediator = scope.ServiceProvider.GetRequiredService<IMediator>();

            try
            {
                await mediator.Send(new EvaluateSubmissionEssayAiCommand(submissionId, _workerId), cancellationToken);
            }
            catch (OperationCanceledException) when (cancellationToken.IsCancellationRequested)
            {
                break;
            }
            catch (Exception ex)
            {
                logger.LogError(ex, "Failed to evaluate essay AI feedback for submission {SubmissionId}", submissionId);
            }

            // A long queue can take longer than the monitoring page's silence limit; each submission is a round.
            heartbeat?.Completed(WorkerHeartbeat.AiFeedback);
        }
    }
}

