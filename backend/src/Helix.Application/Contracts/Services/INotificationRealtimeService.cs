using Helix.Application.Features.Notifications.DTOs;

namespace Helix.Application.Contracts.Services;

public interface INotificationRealtimeService
{
    Task PushNotificationAsync(long userId, NotificationDto notification, CancellationToken cancellationToken = default);
    /// <summary>Tells every connected device of the user that their sessions were revoked (clients re-check their token).</summary>
    Task NotifySessionsRevokedAsync(long userId, CancellationToken cancellationToken = default);
    Task PushNotificationsAsync(IEnumerable<long> userIds, NotificationDto notification, CancellationToken cancellationToken = default);
}
