using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.LearningCompanion.ClassExercises;
using Helix.Infrastructure.Options;
using MediatR;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace Helix.Infrastructure.Services;

/// <summary>
/// Tags the questions of each class exercise published from now on with learning topics (learning-profile slice 4.3), a minute or so
/// after it is published, so a grade returned later can count toward the student's topics. An exercise whose AI call fails waits longer
/// before each new try (up to an hour); nothing is tagged while Gemini has no key or the table is not there yet.
/// </summary>
public sealed class ExerciseTopicTaggingWorker(
    IServiceScopeFactory scopes,
    IOptions<GeminiOptions> gemini,
    ILogger<ExerciseTopicTaggingWorker> logger,
    WorkerHeartbeat? heartbeat = null) : BackgroundService
{
    public static readonly TimeSpan Interval = TimeSpan.FromSeconds(60);
    private static readonly TimeSpan MaxWait = TimeSpan.FromHours(1);
    private static readonly TimeSpan EmptyWait = TimeSpan.FromHours(6);
    private const int ScanSize = 20;
    private const int PerPass = 5;

    private readonly Dictionary<long, (int Failures, DateTimeOffset Until)> _waiting = [];

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                if (!string.IsNullOrWhiteSpace(gemini.Value.ApiKey)) await PassAsync(stoppingToken);
                heartbeat?.Completed(WorkerHeartbeat.ExerciseTopics);
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested) { break; }
            catch (Exception error)
            {
                heartbeat?.Failed(WorkerHeartbeat.ExerciseTopics, error);
                logger.LogError(error, "Class exercise topic scan failed.");
            }
            try { await Task.Delay(Interval, stoppingToken); }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested) { break; }
        }
    }

    private async Task PassAsync(CancellationToken ct)
    {
        List<long> pending;
        await using (var scan = scopes.CreateAsyncScope())
        {
            var db = scan.ServiceProvider.GetRequiredService<IApplicationDbContext>();
            if (!await db.HasExerciseTopicSchemaAsync(ct)) return;
            pending = await ClassExerciseTopics.PendingAsync(db, ClassExerciseTopics.TaggingSince, ScanSize, ct);
        }

        var now = DateTimeOffset.UtcNow;
        foreach (var id in pending.Where(id => !_waiting.TryGetValue(id, out var wait) || wait.Until <= now).Take(PerPass))
        {
            ExerciseTopicTagOutcome outcome;
            try
            {
                await using var work = scopes.CreateAsyncScope();
                outcome = await work.ServiceProvider.GetRequiredService<ISender>().Send(new TagExerciseTopicsCommand(id), ct);
            }
            catch (OperationCanceledException) when (ct.IsCancellationRequested) { throw; }
            catch (Exception error)
            {
                logger.LogError(error, "Class exercise {AssignmentId}: topic tagging will retry.", id);
                outcome = ExerciseTopicTagOutcome.Failed;
            }

            switch (outcome)
            {
                case ExerciseTopicTagOutcome.Failed:
                    var failures = _waiting.TryGetValue(id, out var wait) ? wait.Failures + 1 : 1;
                    var delay = TimeSpan.FromMinutes(Math.Min(MaxWait.TotalMinutes, Math.Pow(2, failures - 1)));
                    _waiting[id] = (failures, DateTimeOffset.UtcNow + delay);
                    break;
                case ExerciseTopicTagOutcome.Empty or ExerciseTopicTagOutcome.Skipped:
                    _waiting[id] = (0, DateTimeOffset.UtcNow + EmptyWait);
                    break;
                default:
                    _waiting.Remove(id);
                    break;
            }
        }
    }
}
