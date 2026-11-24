using Helix.Domain.Common;

namespace Helix.Domain.Entities;

/// <summary>Private server-owned OAuth credentials and reconciliation state; never exposed through the Data API.</summary>
public sealed class GoogleCalendarConnection : BaseEntity
{
    public long UserId { get; set; }
    public string ConnectionKey { get; set; } = Guid.NewGuid().ToString("N");
    public string? GoogleSubject { get; set; }
    public string? AccountEmail { get; set; }
    public string? ProtectedRefreshToken { get; set; }
    public string? CalendarId { get; set; }
    public string ManagedEventsJson { get; set; } = "{}";
    public string? PendingStateHash { get; set; }
    public string? ProtectedVerifier { get; set; }
    public DateTimeOffset? PendingExpiresAt { get; set; }
    public DateTimeOffset? LeaseUntil { get; set; }
    public DateTimeOffset? NextSyncAt { get; set; }
    public DateTimeOffset? LastSyncedAt { get; set; }
    public long ChangeVersion { get; set; }
    public string? LastMeetError { get; set; }
    public string? LastError { get; set; }
    public bool NeedsReconnect { get; set; }
    public User User { get; set; } = null!;
}
