using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Notifications.DTOs;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Microsoft.Extensions.Logging;

namespace Helix.Application.Common.Notifications;

public class AppNotificationPublisher : IAppNotificationPublisher
{
    private readonly IApplicationDbContext _context;
    private readonly IDateTimeService _clock;
    private readonly INotificationRealtimeService? _realtimeService;
    private readonly ILogger<AppNotificationPublisher> _logger;

    private readonly List<QueuedPush> _queuedPushes = [];

    public AppNotificationPublisher(
        IApplicationDbContext context,
        IDateTimeService clock,
        ILogger<AppNotificationPublisher> logger,
        INotificationRealtimeService? realtimeService = null)
    {
        _context = context;
        _clock = clock;
        _logger = logger;
        _realtimeService = realtimeService;
    }

    public void Enqueue(
        long userId,
        NotificationType type,
        string title,
        string? content,
        string? linkUrl)
    {
        if (userId <= 0) return;

        var now = new DateTimeOffset(DateTime.SpecifyKind(_clock.UtcNow, DateTimeKind.Utc));
        _context.Notifications.Add(new Notification
        {
            UserId = userId,
            Type = type,
            Title = title,
            Content = content,
            LinkUrl = linkUrl,
            CreatedAt = now,
            IsRead = false
        });

        _queuedPushes.Add(new QueuedPush([userId], new NotificationDto
        {
            Type = type,
            Title = title,
            Content = content,
            LinkUrl = linkUrl,
            CreatedAt = now,
            IsRead = false
        }));
    }

    public void EnqueueMany(
        IEnumerable<long> userIds,
        NotificationType type,
        string title,
        string? content,
        string? linkUrl)
    {
        var distinctIds = userIds.Where(id => id > 0).Distinct().ToList();
        if (distinctIds.Count == 0) return;

        var now = new DateTimeOffset(DateTime.SpecifyKind(_clock.UtcNow, DateTimeKind.Utc));
        foreach (var userId in distinctIds)
        {
            _context.Notifications.Add(new Notification
            {
                UserId = userId,
                Type = type,
                Title = title,
                Content = content,
                LinkUrl = linkUrl,
                CreatedAt = now,
                IsRead = false
            });
        }

        _queuedPushes.Add(new QueuedPush(distinctIds, new NotificationDto
        {
            Type = type,
            Title = title,
            Content = content,
            LinkUrl = linkUrl,
            CreatedAt = now,
            IsRead = false
        }));
    }

    public async Task DispatchQueuedRealtimeAsync(CancellationToken cancellationToken = default)
    {
        if (_realtimeService == null || _queuedPushes.Count == 0)
        {
            _queuedPushes.Clear();
            return;
        }

        var pushesToRun = _queuedPushes.ToList();
        _queuedPushes.Clear();

        foreach (var push in pushesToRun)
        {
            try
            {
                if (push.UserIds.Count == 1)
                {
                    await _realtimeService.PushNotificationAsync(push.UserIds[0], push.Payload, cancellationToken);
                }
                else if (push.UserIds.Count > 1)
                {
                    await _realtimeService.PushNotificationsAsync(push.UserIds, push.Payload, cancellationToken);
                }
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "Failed to dispatch queued realtime notification {Title}", push.Payload.Title);
            }
        }
    }

    public async Task PublishAndSaveAsync(
        long userId,
        NotificationType type,
        string title,
        string? content,
        string? linkUrl,
        CancellationToken cancellationToken = default)
    {
        Enqueue(userId, type, title, content, linkUrl);
        await _context.SaveChangesAsync(cancellationToken);
        await DispatchQueuedRealtimeAsync(cancellationToken);
    }

    public async Task PublishManyAndSaveAsync(
        IEnumerable<long> userIds,
        NotificationType type,
        string title,
        string? content,
        string? linkUrl,
        CancellationToken cancellationToken = default)
    {
        EnqueueMany(userIds, type, title, content, linkUrl);
        await _context.SaveChangesAsync(cancellationToken);
        await DispatchQueuedRealtimeAsync(cancellationToken);
    }

    private sealed record QueuedPush(IReadOnlyList<long> UserIds, NotificationDto Payload);
}
