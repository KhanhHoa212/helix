using Helix.Domain.Common;

namespace Helix.Domain.Entities;

public class ContentAudioAccess : BaseEntity
{
    public long BlockId { get; set; }
    public long StimulusVersionId { get; set; }
    public string RequestKey { get; set; } = "";
    public int GrantNumber { get; set; }
    public string Status { get; set; } = "Granted";
    public DateTimeOffset RequestedAt { get; set; } = DateTimeOffset.UtcNow;
    public string? ErrorCode { get; set; }
}
