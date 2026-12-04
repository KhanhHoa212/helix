using System.Diagnostics;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.AiPractice.Commands.ApplyPronunciationScore;
using Helix.Infrastructure.Options;
using MediatR;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace Helix.Infrastructure.Services;

/// <summary>
/// Drains <see cref="PronunciationScoringQueue"/>: scores each recording with pronunciation-service
/// and stores the result on the turn. Runs a few consumers in parallel (the service is CPU bound).
/// </summary>
public sealed class PronunciationScoringWorker(
    PronunciationScoringQueue queue,
    IServiceScopeFactory scopes,
    IOptions<PronunciationServiceOptions> options,
    ILogger<PronunciationScoringWorker> logger,
    WorkerHeartbeat? heartbeat = null) : BackgroundService
{
    protected override Task ExecuteAsync(CancellationToken stoppingToken)
    {
        var consumers = Math.Clamp(options.Value.MaxConcurrentScoring, 1, 8);
        return Task.WhenAll(Enumerable.Range(0, consumers).Select(_ => ConsumeAsync(stoppingToken)));
    }

    private async Task ConsumeAsync(CancellationToken stoppingToken)
    {
        try
        {
            await foreach (var job in queue.Reader.ReadAllAsync(stoppingToken))
            {
                try
                {
                    await ProcessAsync(job, stoppingToken);
                    heartbeat?.Completed(WorkerHeartbeat.Pronunciation);
                }
                catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
                {
                    break;
                }
                catch (Exception exception)
                {
                    heartbeat?.Failed(WorkerHeartbeat.Pronunciation, exception);
                    logger.LogError(exception, "Pronunciation scoring failed for turn {TurnId}.", job.TurnId);
                }
                finally
                {
                    queue.MarkDone(job);
                }
            }
        }
        catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
        {
            // Shutting down.
        }
    }

    private async Task ProcessAsync(PronunciationScoringJob job, CancellationToken stoppingToken)
    {
        await using var scope = scopes.CreateAsyncScope();
        var scorer = scope.ServiceProvider.GetRequiredService<IPronunciationAssessmentService>();
        var stopwatch = Stopwatch.StartNew();

        var assessment = await scorer.AssessAsync(
            job.AudioBytes,
            job.FileName,
            job.ContentType,
            job.ReferenceText,
            stoppingToken,
            referenceIsTranscript: true);
        if (assessment is null)
            return;

        var scoredMs = stopwatch.ElapsedMilliseconds;
        var sender = scope.ServiceProvider.GetRequiredService<ISender>();
        var applied = await sender.Send(new ApplyPronunciationScoreCommand(job.TurnId, assessment), stoppingToken);

        logger.LogInformation(
            "Pronunciation scored for turn {TurnId} (session {SessionId}): overall {Score}, gop={GopMs}ms, total={TotalMs}ms, applied={Applied}, gate={Gate}/{Verdict}.",
            job.TurnId,
            job.SessionId,
            Math.Round(assessment.OverallScore),
            scoredMs,
            stopwatch.ElapsedMilliseconds,
            applied,
            assessment.Reliability,
            assessment.GateVerdict ?? "-");
    }
}
