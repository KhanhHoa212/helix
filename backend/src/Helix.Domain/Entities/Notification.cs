using Helix.Domain.Enums;

namespace Helix.Domain.Entities;

/// <summary>
/// User notification (new assignment, grade returned, deadline reminder, etc.).
/// Maps to DB table: notifications
/// </summary>
public class Notification
{
    public long Id { get; set; }

    public long UserId { get; set; }

    public NotificationType Type { get; set; }

    public string Title { get; set; } = string.Empty;

    public string? Content { get; set; }

    public string? LinkUrl { get; set; }

    public bool IsRead { get; set; }

    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;

    // Navigation properties
    public virtual User User { get; set; } = null!;
}
