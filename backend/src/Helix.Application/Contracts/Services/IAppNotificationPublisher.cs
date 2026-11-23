using Helix.Domain.Enums;

namespace Helix.Application.Contracts.Services;

public interface IAppNotificationPublisher
{
    void Enqueue(
        long userId,
        NotificationType type,
        string title,
        string? content,
        string? linkUrl);

    void EnqueueMany(
        IEnumerable<long> userIds,
        NotificationType type,
        string title,
        string? content,
        string? linkUrl);

    Task DispatchQueuedRealtimeAsync(CancellationToken cancellationToken = default);

    Task PublishAndSaveAsync(
        long userId,
        NotificationType type,
        string title,
        string? content,
        string? linkUrl,
        CancellationToken cancellationToken = default);

    Task PublishManyAndSaveAsync(
        IEnumerable<long> userIds,
        NotificationType type,
        string title,
        string? content,
        string? linkUrl,
        CancellationToken cancellationToken = default);
}
