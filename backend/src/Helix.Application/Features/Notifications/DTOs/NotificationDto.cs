using Helix.Domain.Enums;

namespace Helix.Application.Features.Notifications.DTOs;

public class NotificationDto
{
    public long Id { get; set; }
    public NotificationType Type { get; set; }
    public string Title { get; set; } = string.Empty;
    public string? Content { get; set; }
    public string? LinkUrl { get; set; }
    public bool IsRead { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
}

public record UnreadNotificationCountDto(int Count);
