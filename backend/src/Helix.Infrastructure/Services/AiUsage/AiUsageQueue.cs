using System.Threading.Channels;
using Helix.Domain.Entities;

namespace Helix.Infrastructure.Services.AiUsage;

/// <summary>
/// In-memory hand-off between AI operations and <see cref="AiUsageWriter"/>. Enqueue never blocks or throws; when the
/// queue is full the new event is dropped and counted (metrics are best-effort).
/// </summary>
public sealed class AiUsageQueue
{
    internal const int Capacity = 5000;

    private readonly Channel<AiUsageEvent> _channel;
    private long _dropped;

    public AiUsageQueue()
    {
        _channel = Channel.CreateBounded<AiUsageEvent>(
            new BoundedChannelOptions(Capacity)
            {
                FullMode = BoundedChannelFullMode.DropWrite,
                SingleReader = true,
                SingleWriter = false
            },
            // With DropWrite, TryWrite still reports success, so drops are counted here.
            _ => Interlocked.Increment(ref _dropped));
    }

    public ChannelReader<AiUsageEvent> Reader => _channel.Reader;

    /// <summary>Returns false only when the queue was completed; a full queue drops the event and counts it.</summary>
    public bool TryEnqueue(AiUsageEvent usageEvent) => _channel.Writer.TryWrite(usageEvent);

    /// <summary>Events dropped since the last call, then resets the counter.</summary>
    public long TakeDroppedCount() => Interlocked.Exchange(ref _dropped, 0);
}
