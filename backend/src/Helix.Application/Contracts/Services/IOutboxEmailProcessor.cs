namespace Helix.Application.Contracts.Services;

public interface IOutboxEmailProcessor
{
    void Trigger();
    Task<int> ProcessPendingJobsAsync(CancellationToken cancellationToken = default);
}
