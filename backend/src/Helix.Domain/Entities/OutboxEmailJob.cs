using Helix.Domain.Common;
using Helix.Domain.Enums;

namespace Helix.Domain.Entities;

public class OutboxEmailJob : BaseEntity
{
    public string ToEmail { get; set; } = null!;
    public string Subject { get; set; } = null!;
    public string Body { get; set; } = null!;
    public OutboxEmailStatus Status { get; set; } = OutboxEmailStatus.Pending;
    public int RetryCount { get; set; }
    public string? LastError { get; set; }
    public DateTimeOffset? SentAt { get; set; }
    public DateTimeOffset? ClaimedAt { get; set; }
    public string? ClaimedBy { get; set; }
}
