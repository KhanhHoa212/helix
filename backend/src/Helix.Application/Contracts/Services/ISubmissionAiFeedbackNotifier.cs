namespace Helix.Application.Contracts.Services;

/// <summary>
/// Thread-safe notification channel to wake the background submission AI feedback worker.
/// </summary>
public interface ISubmissionAiFeedbackNotifier
{
    void Notify();
    Task WaitForNotificationAsync(TimeSpan timeout, CancellationToken cancellationToken);
}

