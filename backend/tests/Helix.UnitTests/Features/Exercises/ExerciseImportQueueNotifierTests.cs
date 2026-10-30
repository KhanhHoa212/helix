using Helix.Infrastructure.Services;

namespace Helix.UnitTests.Features.Exercises;

public class ExerciseImportQueueNotifierTests
{
    [Fact]
    public async Task Wait_QueuedNotifications_CoalescesAndCompletes()
    {
        var notifier = new ExerciseImportQueueNotifier();
        notifier.Notify(); notifier.Notify();
        await notifier.WaitForNotificationAsync(TimeSpan.FromSeconds(1), CancellationToken.None);
        await notifier.WaitForNotificationAsync(TimeSpan.Zero, CancellationToken.None);
    }

    [Fact]
    public async Task Wait_HostStops_PropagatesCancellation()
    {
        var notifier = new ExerciseImportQueueNotifier();
        using var stop = new CancellationTokenSource();
        stop.Cancel();
        await Assert.ThrowsAnyAsync<OperationCanceledException>(() =>
            notifier.WaitForNotificationAsync(TimeSpan.FromSeconds(5), stop.Token));
    }
}
