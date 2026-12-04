using System.Collections.Concurrent;
using System.Threading.Channels;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.SelfStudy.Ai;
using MediatR;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace Helix.Infrastructure.Services;

/// <summary>A job to run, or a student and skill to check.</summary>
public sealed record SelfStudyAiWork(long? JobId, long? StudentId, string? Skill, int QuestionCount = 5);

/// <summary>
/// The work this API process queued, in memory. A job lost on a restart stays in <c>content_jobs</c> until its lease runs out and
/// is then closed; a later request queues a new one.
/// </summary>
public sealed class SelfStudyAiQueue(ILogger<SelfStudyAiQueue> logger) : ISelfStudyAiQueue
{
    private readonly Channel<SelfStudyAiWork> _channel = Channel.CreateBounded<SelfStudyAiWork>(new BoundedChannelOptions(200)
    {
        FullMode = BoundedChannelFullMode.DropWrite,
        SingleReader = true,
    });

    /// <summary>Follow-up jobs since the student's last session start or end, by student and skill.</summary>
    private readonly ConcurrentDictionary<(long StudentId, string Skill), int> _followUps = new();

    /// <summary>When the student's opening of self-study last asked for a check, by student and skill.</summary>
    private readonly ConcurrentDictionary<(long StudentId, string Skill), DateTimeOffset> _warmUps = new();

    /// <summary>Opening self-study again within this time asks for nothing: the first check already looked.</summary>
    public static readonly TimeSpan WarmUpInterval = TimeSpan.FromMinutes(10);

    internal ChannelReader<SelfStudyAiWork> Reader => _channel.Reader;

    public void Enqueue(long jobId)
    {
        if (!_channel.Writer.TryWrite(new(jobId, null, null)))
            logger.LogWarning("Self-study AI queue is full; job {JobId} will expire unrun.", jobId);
    }

    // A dropped check costs nothing: the next session start or end asks again. Called on a session event, so it also allows a new
    // run of follow-ups.
    public void RequestCheck(long studentId, string skill, int questionCount)
    {
        _followUps[(studentId, skill)] = 0;
        _channel.Writer.TryWrite(new(null, studentId, skill, questionCount));
    }

    // Size 0: the check reads the size of the student's latest session of the skill. Does not start a new run of follow-ups.
    public void RequestWarmUp(long studentId, string skill) => TryWarmUp(studentId, skill, DateTimeOffset.UtcNow);

    /// <summary>Asks for the check unless one was asked for less than <see cref="WarmUpInterval"/> before <paramref name="now"/>.</summary>
    internal bool TryWarmUp(long studentId, string skill, DateTimeOffset now)
    {
        var key = (studentId, skill);
        var last = _warmUps.GetOrAdd(key, DateTimeOffset.MinValue);
        if (now - last < WarmUpInterval || !_warmUps.TryUpdate(key, now, last)) return false;
        if (_warmUps.Count > 10_000)
            foreach (var old in _warmUps.Where(entry => now - entry.Value >= WarmUpInterval).Select(entry => entry.Key).ToList())
                _warmUps.TryRemove(old, out _);
        return _channel.Writer.TryWrite(new(null, studentId, skill, 0));
    }

    /// <summary>Counts one more follow-up for the student and skill; false once the run is as long as allowed.</summary>
    internal bool TryFollowUp(long studentId, string skill, int maxFollowUps) =>
        _followUps.AddOrUpdate((studentId, skill), 1, (_, count) => count + 1) <= maxFollowUps;

    /// <summary>A check after a job, which does not start a new run of follow-ups.</summary>
    internal void RequestFollowUp(long studentId, string skill, int questionCount) =>
        _channel.Writer.TryWrite(new(null, studentId, skill, questionCount));
}

/// <summary>Used when self-study AI is off: nothing is ever queued, so nothing needs a worker.</summary>
public sealed class DisabledSelfStudyAiQueue : ISelfStudyAiQueue
{
    public void Enqueue(long jobId) { }
    public void RequestCheck(long studentId, string skill, int questionCount) { }
    public void RequestWarmUp(long studentId, string skill) { }
}

/// <summary>
/// Runs the queued work one item at a time, each in its own scope, so this process never holds more than one database connection
/// for it (the shared session pooler is small).
/// </summary>
public sealed class SelfStudyAiWorker(SelfStudyAiQueue queue, IServiceScopeFactory scopes, SelfStudyAiPolicy policy,
    ILogger<SelfStudyAiWorker> logger, WorkerHeartbeat? heartbeat = null) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        try
        {
            await foreach (var work in queue.Reader.ReadAllAsync(stoppingToken))
            {
                try
                {
                    await using var scope = scopes.CreateAsyncScope();
                    var sender = scope.ServiceProvider.GetRequiredService<ISender>();
                    if (work.JobId is { } jobId)
                    {
                        var outcome = await sender.Send(new RunSelfStudyAiJobCommand(jobId), stoppingToken);
                        // Keeps writing while the student is still short, but after a pause and only a few jobs in a row, so the
                        // shared database stays free for students answering. The check still applies the daily ceiling.
                        if (outcome is { Status: "Completed", Saved: > 0, StudentId: { } owner, Skill: { Length: > 0 } skill } &&
                            queue.TryFollowUp(owner, skill, policy.MaxFollowUps))
                            _ = FollowUpLaterAsync(owner, skill, outcome.QuestionCount, stoppingToken);
                    }
                    else if (work is { StudentId: { } studentId, Skill: { } skill })
                        await sender.Send(new CheckSelfStudyAiCommand(studentId, skill, work.QuestionCount), stoppingToken);
                    heartbeat?.Completed(WorkerHeartbeat.SelfStudyAi);
                }
                catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested) { break; }
                catch (Exception exception)
                {
                    logger.LogError(exception, "Self-study AI work for job {JobId} / student {StudentId} could not run.",
                        work.JobId, work.StudentId);
                    heartbeat?.Failed(WorkerHeartbeat.SelfStudyAi, exception);
                }
            }
        }
        catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested) { }
    }

    private async Task FollowUpLaterAsync(long studentId, string skill, int questionCount, CancellationToken stoppingToken)
    {
        try
        {
            await Task.Delay(policy.FollowUpPause, stoppingToken);
            queue.RequestFollowUp(studentId, skill, questionCount);
        }
        catch (OperationCanceledException) { }
    }
}
