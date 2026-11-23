using Helix.Domain.Common;
using Helix.Domain.Enums;

namespace Helix.Domain.Entities;

public class OutboxEmailJob : BaseEntity
{
    public string ToEmail { get; set; } = null!;
    public string Subject { get; set; } = null!;
    public string Body { get; set; } = null!;

    /// <summary>
    /// When the email stops being useful (the activation/reset link inside has expired). A job
    /// still undelivered by then is dropped and its body cleared, so a stuck queue never keeps
    /// live links around. Null for emails without a time-limited link.
    /// </summary>
    public DateTimeOffset? ExpiresAt { get; set; }
    public OutboxEmailStatus Status { get; set; } = OutboxEmailStatus.Pending;
    public int RetryCount { get; set; }
    public string? LastError { get; set; }
    public DateTimeOffset? SentAt { get; set; }
    public DateTimeOffset? ClaimedAt { get; set; }
    public string? ClaimedBy { get; set; }
}
