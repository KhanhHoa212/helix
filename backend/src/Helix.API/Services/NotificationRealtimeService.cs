using Helix.API.Hubs;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Notifications.DTOs;
using Microsoft.AspNetCore.SignalR;

namespace Helix.API.Services;

public class NotificationRealtimeService : INotificationRealtimeService
{
    private readonly IHubContext<NotificationHub> _hubContext;
    private readonly ILogger<NotificationRealtimeService> _logger;

    public NotificationRealtimeService(
        IHubContext<NotificationHub> hubContext,
        ILogger<NotificationRealtimeService> logger)
    {
        _hubContext = hubContext;
        _logger = logger;
    }

    public async Task PushNotificationAsync(
        long userId,
        NotificationDto notification,
        CancellationToken cancellationToken = default)
    {
        try
        {
            await _hubContext.Clients
                .User(userId.ToString())
                .SendAsync("ReceiveNotification", notification, cancellationToken);
            
            // Debug: a bulk enrollment pushes once per student, which floods Information logs.
            _logger.LogDebug("Realtime notification {NotificationId} pushed to user {UserId}", notification.Id, userId);
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Failed to push realtime notification to user {UserId}", userId);
        }
    }

    public async Task NotifySessionsRevokedAsync(long userId, CancellationToken cancellationToken = default)
    {
        try
        {
            await _hubContext.Clients
                .User(userId.ToString())
                .SendAsync("SessionsRevoked", cancellationToken);
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Failed to push sessions-revoked signal to user {UserId}", userId);
        }
    }

    public async Task PushNotificationsAsync(
        IEnumerable<long> userIds,
        NotificationDto notification,
        CancellationToken cancellationToken = default)
    {
        var userList = userIds.Select(id => id.ToString()).Distinct().ToList();
        if (userList.Count == 0) return;

        try
        {
            await _hubContext.Clients
                .Users(userList)
                .SendAsync("ReceiveNotification", notification, cancellationToken);

            _logger.LogDebug("Realtime notification pushed to {Count} users", userList.Count);
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Failed to push realtime notification to multiple users ({Count})", userList.Count);
        }
    }
}
