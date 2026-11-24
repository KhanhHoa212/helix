using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Notifications.DTOs;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Microsoft.Extensions.Logging;

namespace Helix.Application.Common.Notifications;

public class AppNotificationPublisher : IAppNotificationPublisher
{
    // Mirrors NotificationConfiguration (title varchar(255), content varchar(500)). Notifications are
    // usually saved in the business transaction, so an over-long text built from class, course or
    // user names must be shortened here instead of failing (and rolling back) the operation.
    public const int MaxTitleLength = 255;
    public const int MaxContentLength = 500;
    private const char Ellipsis = '…'; // horizontal ellipsis

    private readonly IApplicationDbContext _context;
    private readonly IDateTimeService _clock;
    private readonly INotificationRealtimeService? _realtimeService;
    private readonly ILogger<AppNotificationPublisher> _logger;

    private readonly List<Notification> _queuedNotifications = [];

    // One request scope never shows the same person two notifications of one type for the same page:
    // a later enqueue for the same (user, type, link) replaces the text of the queued row (no DB query).
    private readonly Dictionary<(long UserId, NotificationType Type, string? LinkUrl), Notification> _queuedByKey = [];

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
        var sanitizedLink = NotificationUrlSanitizer.Sanitize(linkUrl);
        AddOrReplace(userId, type, Shorten(title, MaxTitleLength)!, Shorten(content, MaxContentLength), sanitizedLink, now);
    }

    private void AddOrReplace(
        long userId,
        NotificationType type,
        string title,
        string? content,
        string? sanitizedLink,
        DateTimeOffset now)
    {
        var key = (userId, type, sanitizedLink);
        if (_queuedByKey.TryGetValue(key, out var queued))
        {
            queued.Title = title;
            queued.Content = content;
            return;
        }

        var entity = new Notification
        {
            UserId = userId,
            Type = type,
            Title = title,
            Content = content,
            LinkUrl = sanitizedLink,
            CreatedAt = now,
            IsRead = false
        };

        _context.Notifications.Add(entity);
        _queuedNotifications.Add(entity);
        _queuedByKey[key] = entity;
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
        var sanitizedLink = NotificationUrlSanitizer.Sanitize(linkUrl);
        var safeTitle = Shorten(title, MaxTitleLength)!;
        var safeContent = Shorten(content, MaxContentLength);
        foreach (var userId in distinctIds)
        {
            AddOrReplace(userId, type, safeTitle, safeContent, sanitizedLink, now);
        }
    }

    /// <summary>
    /// Cuts <paramref name="value"/> to at most <paramref name="maxLength"/> UTF-16 units, ending with an
    /// ellipsis, without splitting a surrogate pair. Null stays null.
    /// </summary>
    private static string? Shorten(string? value, int maxLength)
    {
        if (value is null || value.Length <= maxLength) return value;

        var cut = maxLength - 1;
        if (char.IsHighSurrogate(value[cut - 1])) cut--;
        return string.Concat(value.AsSpan(0, cut).TrimEnd(), Ellipsis.ToString());
    }

    public async Task DispatchQueuedRealtimeAsync(CancellationToken cancellationToken = default)
    {
        if (_realtimeService == null || _queuedNotifications.Count == 0)
        {
            _queuedNotifications.Clear();
            _queuedByKey.Clear();
            return;
        }

        var notificationsToDispatch = _queuedNotifications.ToList();
        _queuedNotifications.Clear();
        // Rows being pushed are saved by now; a later enqueue must create a new notification.
        _queuedByKey.Clear();

        if (cancellationToken.IsCancellationRequested)
        {
            _logger.LogDebug(
                "Skipping realtime push because cancellation was requested; notifications were already persisted to database.");
            return;
        }

        var parallelOptions = new ParallelOptions
        {
            MaxDegreeOfParallelism = 10,
            CancellationToken = cancellationToken
        };

        try
        {
            await Parallel.ForEachAsync(notificationsToDispatch, parallelOptions, async (notification, ct) =>
            {
                if (notification.Id <= 0)
                {
                    _logger.LogWarning(
                        "Skipping realtime push for notification {Title} (UserId: {UserId}) because Id is {Id} (entity must be saved before realtime dispatch).",
                        notification.Title, notification.UserId, notification.Id);
                    return;
                }

                try
                {
                    var payload = new NotificationDto
                    {
                        Id = notification.Id,
                        Type = notification.Type,
                        Title = notification.Title,
                        Content = notification.Content,
                        LinkUrl = notification.LinkUrl,
                        CreatedAt = notification.CreatedAt,
                        IsRead = notification.IsRead
                    };

                    await _realtimeService.PushNotificationAsync(notification.UserId, payload, ct);
                }
                catch (OperationCanceledException) when (ct.IsCancellationRequested)
                {
                    // Caller token was cancelled; suppress to avoid masking successful DB transaction
                }
                catch (Exception ex)
                {
                    _logger.LogWarning(ex, "Failed to dispatch queued realtime notification {Title} for user {UserId}", notification.Title, notification.UserId);
                }
            });
        }
        catch (OperationCanceledException)
        {
            _logger.LogDebug(
                "Realtime notification delivery was canceled; all notifications were already persisted to database.");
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
}
