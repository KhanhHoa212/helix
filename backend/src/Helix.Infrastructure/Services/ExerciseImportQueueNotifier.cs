using System.Threading.Channels;
using Helix.Application.Contracts.Services;

namespace Helix.Infrastructure.Services;

public class ExerciseImportQueueNotifier : IExerciseImportQueueNotifier
{
    private readonly Channel<bool> _channel = Channel.CreateBounded<bool>(new BoundedChannelOptions(1)
    {
        FullMode = BoundedChannelFullMode.DropOldest
    });

    public void Notify()
    {
        _channel.Writer.TryWrite(true);
    }

    public async Task WaitForNotificationAsync(TimeSpan timeout, CancellationToken cancellationToken)
    {
        using var cts = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
        cts.CancelAfter(timeout);
        try
        {
            await _channel.Reader.ReadAsync(cts.Token);
        }
        catch (OperationCanceledException) when (!cancellationToken.IsCancellationRequested)
        {
            // Poll periodically even if a notification was lost. Host shutdown still propagates.
        }
    }
}
