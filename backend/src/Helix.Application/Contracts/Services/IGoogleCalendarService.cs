using Helix.Application.Common.Security;

namespace Helix.Application.Contracts.Services;

public sealed record GoogleCalendarStatus(bool Available, bool Connected, string Phase,
    string? Email = null, DateTimeOffset? LastSyncedAt = null, int EventCount = 0, string? CalendarUrl = null,
    string? MeetIssue = null);
public sealed record GoogleCalendarAuthorization(string Url, string Correlation);
public sealed record GoogleCalendarCallback(string RedirectUrl);
public sealed record GoogleCalendarMeetResult(string? MeetingLink, bool Pending, string? Issue = null);

public interface IGoogleCalendarService
{
    Task<GoogleCalendarStatus> StatusAsync(AuthenticatedActor actor, CancellationToken token);
    Task<GoogleCalendarAuthorization> BeginAsync(AuthenticatedActor actor, bool switchAccount, long? meetSessionId, CancellationToken token, bool afterGoogleSignIn = false);
    Task<GoogleCalendarCallback> CompleteAsync(string? code, string? state, string? correlation, string? error, CancellationToken token);
    Task<GoogleCalendarStatus> QueueAsync(AuthenticatedActor actor, CancellationToken token);
    Task<GoogleCalendarMeetResult> CreateSessionMeetAsync(AuthenticatedActor actor, long sessionId, CancellationToken token);
    Task DisconnectAsync(AuthenticatedActor actor, CancellationToken token);
    Task<bool> RunNextAsync(CancellationToken token);
}
