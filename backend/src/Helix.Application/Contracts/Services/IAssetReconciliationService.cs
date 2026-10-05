namespace Helix.Application.Contracts.Services;

public interface IAssetReconciliationService
{
    Task<long> RecordOperationAsync(
        string operationType,
        string targetKey,
        string? sourceKey,
        long? entityId,
        string entityType,
        CancellationToken cancellationToken = default);

    Task MarkCompletedAsync(long logId, CancellationToken cancellationToken = default);

    Task MarkFailedAndCleanupAsync(long logId, string error, CancellationToken cancellationToken = default);

    Task ReconcilePendingOrFailedLogsAsync(CancellationToken cancellationToken = default);
}
