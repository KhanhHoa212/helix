using System.Collections.Concurrent;
using System.Threading.Channels;
using Helix.Application.Contracts.Services;
using Microsoft.Extensions.Logging;

namespace Helix.Infrastructure.Services;

/// <summary>
/// In-memory queue for GOP scoring jobs plus per-session completion tracking.
/// Consumed by <see cref="PronunciationScoringWorker"/>.
/// </summary>
public sealed class PronunciationScoringQueue : IPronunciationScoringQueue
{
    // Bounded so a pronunciation-service outage cannot grow memory without limit
    // (each job holds the recording, up to 10 MB). Overflow is dropped: scoring is best-effort.
    private const int Capacity = 200;

    private readonly Channel<PronunciationScoringJob> _channel = Channel.CreateBounded<PronunciationScoringJob>(
        new BoundedChannelOptions(Capacity)
        {
            FullMode = BoundedChannelFullMode.Wait,
            SingleReader = false,
            SingleWriter = false
        });

    private readonly ConcurrentDictionary<long, ConcurrentDictionary<long, TaskCompletionSource>> _pending = new();
    private readonly PronunciationServiceCircuit _circuit;
    private readonly ILogger<PronunciationScoringQueue> _logger;

    public PronunciationScoringQueue(PronunciationServiceCircuit circuit, ILogger<PronunciationScoringQueue> logger)
    {
        _circuit = circuit;
        _logger = logger;
    }

    internal ChannelReader<PronunciationScoringJob> Reader => _channel.Reader;

    public void Enqueue(PronunciationScoringJob job)
    {
        // Service is known to be down: don't hold the recording in memory or make the report wait.
        // Once the pause ends, the next turn is queued again and acts as the probe.
        if (_circuit.IsOpen)
        {
            _logger.LogDebug("Pronunciation service paused; turn {TurnId} not queued for scoring.", job.TurnId);
            return;
        }

        var sessionJobs = _pending.GetOrAdd(job.SessionId, _ => new ConcurrentDictionary<long, TaskCompletionSource>());
        sessionJobs[job.TurnId] = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);

        if (!_channel.Writer.TryWrite(job))
        {
            _logger.LogWarning(
                "Pronunciation scoring queue is full; turn {TurnId} will not get acoustic scores.",
                job.TurnId);
            MarkDone(job);
        }
    }

    public async Task WaitForSessionAsync(long sessionId, TimeSpan timeout, CancellationToken cancellationToken = default)
    {
        if (!_pending.TryGetValue(sessionId, out var sessionJobs) || sessionJobs.IsEmpty)
            return;

        try
        {
            await Task.WhenAll(sessionJobs.Values.Select(t => t.Task)).WaitAsync(timeout, cancellationToken);
        }
        catch (TimeoutException)
        {
            _logger.LogWarning(
                "Session {SessionId}: {Count} pronunciation job(s) still running after {Timeout}s; report continues without them.",
                sessionId,
                sessionJobs.Count,
                timeout.TotalSeconds);
        }
    }

    internal void MarkDone(PronunciationScoringJob job)
    {
        if (!_pending.TryGetValue(job.SessionId, out var sessionJobs))
            return;

        if (sessionJobs.TryRemove(job.TurnId, out var completion))
            completion.TrySetResult();

        if (sessionJobs.IsEmpty)
            _pending.TryRemove(new KeyValuePair<long, ConcurrentDictionary<long, TaskCompletionSource>>(job.SessionId, sessionJobs));
    }
}

/// <summary>Used when pronunciation scoring is turned off: no worker exists, so nothing is queued or awaited.</summary>
public sealed class DisabledPronunciationScoringQueue : IPronunciationScoringQueue
{
    public void Enqueue(PronunciationScoringJob job)
    {
    }

    public Task WaitForSessionAsync(long sessionId, TimeSpan timeout, CancellationToken cancellationToken = default) =>
        Task.CompletedTask;
}
