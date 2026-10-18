namespace Helix.Application.Contracts.Services;

public interface IExerciseImportQueueNotifier
{
    void Notify();
    Task WaitForNotificationAsync(TimeSpan timeout, CancellationToken cancellationToken);
}
