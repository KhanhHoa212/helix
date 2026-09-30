using Helix.Application.Features.Notifications.DTOs;

namespace Helix.Application.Contracts.Services;

public interface INotificationRealtimeService
{
    Task PushNotificationAsync(long userId, NotificationDto notification, CancellationToken cancellationToken = default);
    Task PushNotificationsAsync(IEnumerable<long> userIds, NotificationDto notification, CancellationToken cancellationToken = default);
}
