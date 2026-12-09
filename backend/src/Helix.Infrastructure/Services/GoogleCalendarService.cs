using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Services;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.Infrastructure.Options;
using Helix.Infrastructure.Persistence;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using Npgsql;

namespace Helix.Infrastructure.Services;

public sealed class GoogleCalendarService(ApplicationDbContext db, GoogleCalendarOptions options,
    GoogleCalendarClient google, IDataProtectionProvider protection, ILogger<GoogleCalendarService> logger) : IGoogleCalendarService
{
    private readonly GoogleCalendarTokenProtector protector = new(options, protection);
    // Connections whose stored credentials this server cannot read (written by another server before the shared token key
    // existed). The worker skips them instead of marking them for reconnection: the server that wrote them can still sync.
    private static readonly System.Collections.Concurrent.ConcurrentDictionary<long, string> unreadable = new();
    private static readonly System.Collections.Concurrent.ConcurrentDictionary<string, DateTimeOffset> meetSupportedCalendars = new();
    private static readonly TimeSpan MeetSupportCacheTtl = TimeSpan.FromHours(6);
    private static readonly int[] MeetPendingBackoffMs = [500, 900, 1300];
    private static DateTimeOffset Now => DateTimeOffset.FromUnixTimeMilliseconds(DateTimeOffset.UtcNow.ToUnixTimeMilliseconds());
    private static void Authorize(AuthenticatedActor actor)
    {
        if (actor.Status != UserStatus.Active || actor.Role is not (UserRole.Admin or UserRole.Coordinator or UserRole.Mentor or UserRole.Student))
            throw new ForbiddenAccessException("This account cannot connect a timetable.");
    }
    private void RequireConfiguration()
    {
        if (!options.Available) throw new ServiceUnavailableException("Google Calendar is not configured.", "CALENDAR_NOT_CONFIGURED");
    }
    public async Task<GoogleCalendarStatus> StatusAsync(AuthenticatedActor actor, CancellationToken token)
    {
        Authorize(actor);
        if (!options.Available) return new(false, false, "Unavailable");
        return Status(await db.GoogleCalendarConnections.AsNoTracking().SingleOrDefaultAsync(x => x.UserId == actor.Id, token));
    }
    private GoogleCalendarStatus Status(GoogleCalendarConnection? row)
    {
        if (row?.ProtectedRefreshToken is null) return new(options.Available, false, "Disconnected");
        var phase = row.LeaseUntil > Now ? "Syncing" : row.NeedsReconnect ? "Reconnect" : row.LastError is not null ? "Error"
            : row.LastSyncedAt is null || row.NextSyncAt < row.LastSyncedAt.Value.AddMinutes(4) ? "Queued" : "Connected";
        return new(options.Available, true, phase, row.AccountEmail, row.LastSyncedAt,
            JsonSerializer.Deserialize<Dictionary<string, ManagedCalendarEvent>>(row.ManagedEventsJson)?.Count ?? 0,
            row.CalendarId is null ? null : "https://calendar.google.com/calendar/u/0/r?cid=" + Uri.EscapeDataString(Convert.ToBase64String(Encoding.UTF8.GetBytes(row.CalendarId))), row.LastMeetError);
    }
    internal static (string Verifier, long? MeetSessionId) UnpackVerifier(string raw)
    {
        var sep = raw.IndexOf("|meet:", StringComparison.Ordinal);
        if (sep < 0) return (raw, null);
        return long.TryParse(raw[(sep + 6)..], out var id) && id > 0 ? (raw[..sep], id) : (raw[..sep], null);
    }
    public async Task<GoogleCalendarAuthorization> BeginAsync(AuthenticatedActor actor, bool switchAccount, long? meetSessionId, CancellationToken token)
    {
        Authorize(actor); RequireConfiguration();
        if (meetSessionId is long sid)
        {
            if (actor.Role != UserRole.Mentor) throw new ForbiddenAccessException("Only assigned mentors can create Google Meet links.");
            var owns = await db.Sessions.AsNoTracking().AnyAsync(s => s.Id == sid && s.MentorId == actor.Id && s.Status != SessionStatus.Cancelled, token);
            if (!owns) throw new NotFoundException("Session", sid);
        }
        var row = await db.GoogleCalendarConnections.SingleOrDefaultAsync(x => x.UserId == actor.Id, token);
        if (row is null)
        {
            row = new GoogleCalendarConnection { UserId = actor.Id };
            db.GoogleCalendarConnections.Add(row);
            try { await db.SaveChangesAsync(token); }
            catch (DbUpdateException e) when (e.InnerException is PostgresException { SqlState: PostgresErrorCodes.UniqueViolation })
            {
                db.Entry(row).State = EntityState.Detached;
                row = await db.GoogleCalendarConnections.SingleAsync(x => x.UserId == actor.Id, token);
            }
        }
        if (!switchAccount && row.ProtectedRefreshToken is not null && !row.NeedsReconnect)
            throw new ConflictException("Disconnect the current calendar before changing accounts.", "CALENDAR_ALREADY_CONNECTED");
        var state = WebEncoders.Base64UrlEncode(RandomNumberGenerator.GetBytes(32));
        var verifier = WebEncoders.Base64UrlEncode(RandomNumberGenerator.GetBytes(64));
        var correlation = WebEncoders.Base64UrlEncode(RandomNumberGenerator.GetBytes(32));
        var stateHash = GoogleCalendarEvent.Hash(state + ":" + correlation);
        var now = Now;
        var protectedVerifier = protector.Protect(meetSessionId is long targetId ? $"{verifier}|meet:{targetId}" : verifier);
        var changed = await db.GoogleCalendarConnections.Where(x => x.Id == row.Id && (switchAccount || x.ProtectedRefreshToken == null || x.NeedsReconnect) && (x.LeaseUntil == null || x.LeaseUntil <= now))
            .ExecuteUpdateAsync(u => u.SetProperty(x => x.LeaseUntil, (DateTimeOffset?)null).SetProperty(x => x.PendingStateHash, stateHash)
                .SetProperty(x => x.ProtectedVerifier, protectedVerifier).SetProperty(x => x.PendingExpiresAt, now.AddMinutes(10)), token);
        if (changed == 0) throw Busy();
        // Reconnecting keeps the same Google account: Google preselects it and only asks for consent again.
        var loginHint = !switchAccount && row.NeedsReconnect ? row.AccountEmail : null;
        var url = GoogleCalendarOAuth.Url(options, state, verifier, loginHint);
        return new(url, correlation);
    }
    public async Task<GoogleCalendarCallback> CompleteAsync(string? code, string? state, string? correlation, string? error, CancellationToken token)
    {
        RequireConfiguration();
        var failureUrl = options.FrontendBaseUrl + "/login?googleCalendar=error";
        if (string.IsNullOrWhiteSpace(state) || state.Length > 128 || string.IsNullOrWhiteSpace(correlation) || correlation.Length > 128)
            return new(failureUrl);
        var hash = GoogleCalendarEvent.Hash(state + ":" + correlation);
        var now = Now;
        var row = await db.GoogleCalendarConnections.AsNoTracking().Include(x => x.User)
            .SingleOrDefaultAsync(x => x.PendingStateHash == hash && x.PendingExpiresAt > now, token);
        if (row is null) return new(failureUrl);
        string? rawVerifier = null;
        long? meetSessionId = null;
        if (row.ProtectedVerifier is not null)
        {
            try { (rawVerifier, meetSessionId) = UnpackVerifier(protector.Unprotect(row.ProtectedVerifier)); }
            catch (CryptographicException) { rawVerifier = null; }
        }
        CalendarLesson? meetLesson = null;
        if (meetSessionId is long targetSessionId && row.User.Role == UserRole.Mentor)
        {
            meetLesson = await db.Sessions.AsNoTracking()
                .Where(s => s.Id == targetSessionId && s.MentorId == row.UserId && s.Status != SessionStatus.Cancelled)
                .Select(s => new CalendarLesson(s.Id, s.ClassId, s.Class.Name, s.Title, s.Mentor.FullName, s.SessionDate, s.StartTime, s.EndTime, s.MentorId, s.MeetingLink))
                .SingleOrDefaultAsync(token);
        }
        var redirect = meetLesson is not null
            ? $"{options.FrontendBaseUrl}/mentor/classes/{meetLesson.ClassId}/sessions/{meetLesson.Id}?view=session&googleMeet="
            : row.User.Role is UserRole.Admin or UserRole.Coordinator or UserRole.Mentor or UserRole.Student
                ? options.FrontendBaseUrl + "/profile?tab=calendar&googleCalendar="
                : options.FrontendBaseUrl + "/login?googleCalendar=";
        var lease = now.AddMinutes(3);
        if (await db.GoogleCalendarConnections.Where(x => x.Id == row.Id && x.PendingStateHash == hash && x.PendingExpiresAt > now && (x.LeaseUntil == null || x.LeaseUntil <= now))
            .ExecuteUpdateAsync(u => u.SetProperty(x => x.PendingStateHash, (string?)null).SetProperty(x => x.LeaseUntil, lease), token) == 0)
            return new(redirect + "error");
        using var deadline = CancellationTokenSource.CreateLinkedTokenSource(token);
        deadline.CancelAfter(TimeSpan.FromMinutes(2));
        var ct = deadline.Token;
        try
        {
            var actor = new AuthenticatedActor(row.UserId, row.User.Role, row.User.Status);
            Authorize(actor);
            if (error is not null) return new(redirect + "cancelled");
            if (string.IsNullOrWhiteSpace(code) || code.Length > 4096 || string.IsNullOrWhiteSpace(rawVerifier)) return new(redirect + "error");
            var granted = await google.ExchangeAsync(code, rawVerifier, ct);
            // Enforce strict 1-to-1 binding: one Google account can only be actively linked to one HELIX account.
            // Do not revoke the token here because Google revocation would also invalidate the other user's active session.
            var inUseByOther = await db.GoogleCalendarConnections.AsNoTracking()
                .AnyAsync(x => x.UserId != row.UserId && x.GoogleSubject == granted.Subject && x.ProtectedRefreshToken != null, ct);
            if (inUseByOther) return new(redirect + "account_in_use");
            if (row.GoogleSubject != granted.Subject)
            {
                if (row.ProtectedRefreshToken is not null)
                {
                    try { await google.RevokeAsync(protector.Unprotect(row.ProtectedRefreshToken), ct); }
                    catch (Exception e) when (e is CalendarRemoteException or CryptographicException)
                    {
                        logger.LogWarning("Previous calendar token revoke skipped for {ConnectionId} ({ErrorType}).", row.Id, e.GetType().Name);
                    }
                }
                row.CalendarId = null; row.ManagedEventsJson = "{}";
                row.ConnectionKey = Guid.NewGuid().ToString("N"); row.LastSyncedAt = null; row.LastMeetError = null;
            }
            row.GoogleSubject = granted.Subject; row.AccountEmail = granted.Email;
            row.ProtectedRefreshToken = protector.Protect(granted.RefreshToken);
            row.LastError = null; row.NeedsReconnect = false; row.NextSyncAt = Now;
            await SaveOwnedAsync(row, lease, ct);
            if (meetLesson is not null)
            {
                if (!string.IsNullOrWhiteSpace(meetLesson.MeetingLink)) return new(redirect + "created");
                if (!GoogleCalendarEvent.NeedsMeet(meetLesson, actor.Role, actor.Id, Now)) return new(redirect + "ended");
                var meetResult = await EnsureMeetForLessonAsync(row, actor, meetLesson, granted.AccessToken, lease, ct);
                if (meetResult.MeetingLink is not null) return new(redirect + "created");
                if (meetResult.Pending) return new(redirect + "pending");
                if (meetResult.Issue == "UnsupportedAccount") return new(redirect + "unsupported");
                return new(redirect + "error");
            }
            return new(redirect + "connected");
        }
        catch (OperationCanceledException) when (!token.IsCancellationRequested) { return new(redirect + "error"); }
        catch (Exception e) when (e is not OperationCanceledException)
        {
            logger.LogWarning("Calendar connection failed ({ErrorType}).", e.GetType().Name);
            return new(redirect + "error");
        }
        finally { await ReleaseAsync(row.Id, lease); }
    }
    public async Task<GoogleCalendarStatus> QueueAsync(AuthenticatedActor actor, CancellationToken token)
    {
        Authorize(actor); RequireConfiguration();
        var row = await db.GoogleCalendarConnections.AsNoTracking().SingleOrDefaultAsync(x => x.UserId == actor.Id, token);
        if (row?.ProtectedRefreshToken is null || row.NeedsReconnect) throw new ConflictException("Reconnect Google Calendar first.", "CALENDAR_RECONNECT");
        var now = Now;
        if (row.LeaseUntil > now) return Status(row);
        var next = row.LastSyncedAt is { } last && last > now.AddSeconds(-30) ? last.AddSeconds(30) : now;
        await db.GoogleCalendarConnections.Where(x => x.Id == row.Id && (x.LeaseUntil == null || x.LeaseUntil <= now))
            .ExecuteUpdateAsync(u => u.SetProperty(x => x.NextSyncAt, next).SetProperty(x => x.LastError, (string?)null), token);
        return await StatusAsync(actor, token);
    }
    public async Task<GoogleCalendarMeetResult> CreateSessionMeetAsync(AuthenticatedActor actor, long sessionId, CancellationToken token)
    {
        Authorize(actor); RequireConfiguration();
        if (actor.Role != UserRole.Mentor) throw new ForbiddenAccessException("Only assigned mentors can create Google Meet links.");
        var lesson = await db.Sessions.AsNoTracking()
            .Where(s => s.Id == sessionId && s.MentorId == actor.Id && s.Status != SessionStatus.Cancelled)
            .Select(s => new CalendarLesson(s.Id, s.ClassId, s.Class.Name, s.Title, s.Mentor.FullName, s.SessionDate, s.StartTime, s.EndTime, s.MentorId, s.MeetingLink))
            .SingleOrDefaultAsync(token);
        if (lesson is null) throw new NotFoundException("Session", sessionId);
        if (!string.IsNullOrWhiteSpace(lesson.MeetingLink)) return new(lesson.MeetingLink, false);
        if (!GoogleCalendarEvent.NeedsMeet(lesson, actor.Role, actor.Id, Now))
            throw new ConflictException("Cannot create Google Meet for a past session.", "CALENDAR_SESSION_ENDED");
        var row = await db.GoogleCalendarConnections.AsNoTracking().SingleOrDefaultAsync(x => x.UserId == actor.Id, token);
        if (row?.ProtectedRefreshToken is null || row.NeedsReconnect)
            throw new ConflictException("Connect Google Calendar first.", "CALENDAR_RECONNECT");
        var lease = await ClaimAsync(row.Id, token);
        try
        {
            row = await db.GoogleCalendarConnections.AsNoTracking().SingleAsync(x => x.Id == row.Id, token);
            if (row.ProtectedRefreshToken is null || row.NeedsReconnect)
                throw new ConflictException("Connect Google Calendar first.", "CALENDAR_RECONNECT");
            var refresh = protector.Unprotect(row.ProtectedRefreshToken);
            if (protector.NeedsUpgrade(row.ProtectedRefreshToken)) row.ProtectedRefreshToken = protector.Protect(refresh);
            var access = await google.RefreshAsync(refresh, token);
            return await EnsureMeetForLessonAsync(row, actor, lesson, access, lease, token);
        }
        catch (CalendarRemoteException e) when (e.Reason is "Reconnect" or "ConsentRequired" or "PermissionDenied" or "CalendarMissing")
        {
            row.LastError = e.Reason;
            row.NeedsReconnect = true;
            if (e.Reason == "CalendarMissing") { row.CalendarId = null; row.ManagedEventsJson = "{}"; }
            await SaveOwnedAsync(row, lease, token);
            throw new ConflictException("Reconnect Google Calendar first.", "CALENDAR_RECONNECT");
        }
        catch (CryptographicException)
        {
            // The stored token can no longer be read (for example after a key change): ask for a new connection.
            row.LastError = "Reconnect"; row.NeedsReconnect = true;
            await SaveOwnedAsync(row, lease, token);
            throw new ConflictException("Reconnect Google Calendar first.", "CALENDAR_RECONNECT");
        }
        catch (CalendarRemoteException e)
        {
            // Rate limits and Google outages are temporary: report them as such instead of an unexpected error.
            row.LastMeetError = "CreationFailed";
            await SaveOwnedAsync(row, lease, token);
            throw new ServiceUnavailableException(e.Reason == "RateLimited"
                ? "Google Calendar is busy. Try again in a few minutes."
                : "Google Calendar is not responding. Try again shortly.", "CALENDAR_UNAVAILABLE");
        }
        finally { await ReleaseAsync(row.Id, lease); }
    }
    private async Task<GoogleCalendarMeetResult> EnsureMeetForLessonAsync(GoogleCalendarConnection row, AuthenticatedActor actor, CalendarLesson lesson, string access, DateTimeOffset lease, CancellationToken token)
    {
        if (row.CalendarId is null)
        {
            row.CalendarId = await google.CreateCalendarAsync(access, token);
            await SaveOwnedAsync(row, lease, token);
        }
        var now = Now;
        var meetCacheKey = $"{row.ConnectionKey}:{row.CalendarId}";
        if (!meetSupportedCalendars.TryGetValue(meetCacheKey, out var cachedUntil) || cachedUntil <= now)
        {
            if (!await google.SupportsMeetAsync(row.CalendarId, access, token))
            {
                row.LastMeetError = "UnsupportedAccount";
                await SaveOwnedAsync(row, lease, token);
                return new(null, false, "UnsupportedAccount");
            }
            meetSupportedCalendars[meetCacheKey] = now.Add(MeetSupportCacheTtl);
        }
        var managed = JsonSerializer.Deserialize<Dictionary<string, ManagedCalendarEvent>>(row.ManagedEventsJson) ?? new();
        var id = GoogleCalendarEvent.Id(row.ConnectionKey, lesson.Id);
        var body = GoogleCalendarEvent.Body(lesson, row.ConnectionKey, options.FrontendBaseUrl, actor.Role);
        var bodyWithMeet = GoogleCalendarEvent.BodyWithMeet(lesson, row.ConnectionKey, options.FrontendBaseUrl, actor.Role);
        var hash = GoogleCalendarEvent.Hash(JsonSerializer.Serialize(body));
        var upserted = await google.UpsertWithMeetAsync(row.CalendarId, id, bodyWithMeet, body, managed.ContainsKey(id), access, token);
        managed[id] = new(hash, upserted.ETag);
        var meet = upserted.Meet;
        // Poll briefly with snappy backoff when Google is still finalizing the Meet room asynchronously.
        for (var attempt = 0; attempt < MeetPendingBackoffMs.Length && meet.Pending && meet.Url is null; attempt++)
        {
            await Task.Delay(TimeSpan.FromMilliseconds(MeetPendingBackoffMs[attempt]), token);
            meet = await google.GetMeetAsync(row.CalendarId, id, access, token);
        }
        if (meet.Url is not null)
        {
            var changedAt = Now;
            await db.Sessions.Where(s => s.Id == lesson.Id && s.MentorId == actor.Id && s.Status != SessionStatus.Cancelled
                && (s.MeetingLink == null || s.MeetingLink == "") && s.SessionDate == lesson.Date
                && s.StartTime == lesson.Start && s.EndTime == lesson.End)
                .ExecuteUpdateAsync(u => u.SetProperty(s => s.MeetingLink, meet.Url).SetProperty(s => s.UpdatedAt, changedAt), token);
            row.LastMeetError = null;
        }
        else if (meet.Error is not null)
        {
            row.LastMeetError = meet.Error;
        }
        row.ManagedEventsJson = JsonSerializer.Serialize(managed);
        await SaveOwnedAsync(row, lease, token);
        return new(meet.Url, meet.Pending, meet.Error);
    }
    public async Task DisconnectAsync(AuthenticatedActor actor, CancellationToken token)
    {
        Authorize(actor); RequireConfiguration();
        var row = await db.GoogleCalendarConnections.AsNoTracking().SingleOrDefaultAsync(x => x.UserId == actor.Id, token);
        if (row is null) return;
        var lease = await ClaimAsync(row.Id, token, ignorePending: true);
        try
        {
            row = await db.GoogleCalendarConnections.AsNoTracking().SingleAsync(x => x.Id == row.Id, token);
            // Always invalidate pending authorizations too. Keep the calendar and its events as a snapshot.
            if (row.ProtectedRefreshToken is not null)
            {
                // Disconnecting must always work here, even when Google is down or the stored token is unreadable.
                try { await google.RevokeAsync(protector.Unprotect(row.ProtectedRefreshToken), token); }
                catch (Exception e) when (e is CalendarRemoteException or CryptographicException)
                {
                    logger.LogWarning("Calendar token revoke skipped for {ConnectionId} ({ErrorType}).", row.Id, e.GetType().Name);
                }
            }
            row.ProtectedRefreshToken = null; row.LastError = null; row.NeedsReconnect = false; row.NextSyncAt = null;
            await SaveOwnedAsync(row, lease, token);
        }
        finally { await ReleaseAsync(row.Id, lease); }
    }
    public async Task<bool> RunNextAsync(CancellationToken token)
    {
        if (!options.Available) return false;
        await ForgetReconnectedAsync(token);
        var skip = unreadable.Keys.ToArray();
        var now = Now;
        var row = await db.GoogleCalendarConnections.AsNoTracking().Include(x => x.User)
            .Where(x => !skip.Contains(x.Id))
            .Where(x => x.ProtectedRefreshToken != null && !x.NeedsReconnect && x.NextSyncAt <= now && (x.PendingExpiresAt == null || x.PendingExpiresAt <= now) && (x.LeaseUntil == null || x.LeaseUntil <= now))
            .OrderBy(x => x.NextSyncAt).ThenBy(x => x.Id).FirstOrDefaultAsync(token);
        if (row is null) return false;
        DateTimeOffset lease;
        try { lease = await ClaimAsync(row.Id, token); }
        catch (ConflictException) { return true; }
        Dictionary<string,ManagedCalendarEvent>? checkpoint = null;
        using var deadline = CancellationTokenSource.CreateLinkedTokenSource(token);
        deadline.CancelAfter(TimeSpan.FromMinutes(2));
        try
        {
            var ct = deadline.Token;
            row = await db.GoogleCalendarConnections.AsNoTracking().Include(x => x.User).SingleAsync(x => x.Id == row.Id, ct);
            if (row.ProtectedRefreshToken is null || row.NeedsReconnect) return false;
            string refresh;
            try { refresh = protector.Unprotect(row.ProtectedRefreshToken); }
            catch (CryptographicException)
            {
                // Written by another server's key ring: leave the connection untouched for that server to sync.
                unreadable[row.Id] = GoogleCalendarEvent.Hash(row.ProtectedRefreshToken);
                logger.LogWarning("Calendar connection {ConnectionId} is protected by another server's key; skipped here.", row.Id);
                return true;
            }
            if (protector.NeedsUpgrade(row.ProtectedRefreshToken)) row.ProtectedRefreshToken = protector.Protect(refresh);
            var access = await google.RefreshAsync(refresh, ct);
            if (row.CalendarId is null)
            {
                row.CalendarId = await google.CreateCalendarAsync(access, ct);
                await SaveOwnedAsync(row, lease, ct);
            }
            var existing = await google.ListAsync(row.CalendarId, row.ConnectionKey, access, ct);
            var actor = new AuthenticatedActor(row.UserId, row.User.Role, row.User.Status);
            var from = DateOnly.FromDateTime(Now.UtcDateTime.AddHours(7)).AddDays(-30);
            var until = from.AddDays(395);
            var lessons = new List<CalendarLesson>();
            if (actor.Status == UserStatus.Active && actor.Role is UserRole.Admin or UserRole.Coordinator or UserRole.Mentor or UserRole.Student)
                lessons = await SessionReadScope.Apply(db.Sessions.AsNoTracking(), actor)
                    .Where(s => s.Status != SessionStatus.Cancelled && s.SessionDate >= from && s.SessionDate <= until)
                    .OrderBy(s => s.SessionDate).ThenBy(s => s.Id)
                    .Select(s => new CalendarLesson(s.Id, s.ClassId, s.Class.Name, s.Title, s.Mentor.FullName, s.SessionDate, s.StartTime, s.EndTime, s.MentorId, s.MeetingLink)).ToListAsync(ct);

            var managed = JsonSerializer.Deserialize<Dictionary<string,ManagedCalendarEvent>>(row.ManagedEventsJson)!;
            checkpoint = managed;
            var writes = 0;
            var desired = new HashSet<string>();
            foreach (var lesson in lessons)
            {
                var id = GoogleCalendarEvent.Id(row.ConnectionKey, lesson.Id); desired.Add(id);
                var body = GoogleCalendarEvent.Body(lesson, row.ConnectionKey, options.FrontendBaseUrl, actor.Role);
                var hash = GoogleCalendarEvent.Hash(JsonSerializer.Serialize(body));
                if (!(managed.TryGetValue(id, out var saved) && saved.Hash == hash && existing.TryGetValue(id, out var etag) && etag == saved.ETag))
                {
                    var updatedETag = await google.UpsertAsync(row.CalendarId, id, body, existing.ContainsKey(id), access, ct);
                    managed[id] = new(hash, updatedETag);
                    if (++writes % 25 == 0) { row.ManagedEventsJson = JsonSerializer.Serialize(managed); await SaveOwnedAsync(row, lease, ct); }
                }

            }
            foreach (var id in existing.Keys.Union(managed.Keys).Except(desired).ToArray())
            {
                await google.DeleteAsync(row.CalendarId, id, access, ct);
                managed.Remove(id);
                if (++writes % 25 == 0) { row.ManagedEventsJson = JsonSerializer.Serialize(managed); await SaveOwnedAsync(row, lease, ct); }
            }
            row.ManagedEventsJson = JsonSerializer.Serialize(managed);
            row.LastSyncedAt = Now; row.NextSyncAt = Now.AddMinutes(5); row.LastError = null;
            if (actor.Status != UserStatus.Active || actor.Role is not (UserRole.Admin or UserRole.Coordinator or UserRole.Mentor or UserRole.Student))
            {
                await google.RevokeAsync(protector.Unprotect(row.ProtectedRefreshToken!), ct);
                row.ProtectedRefreshToken = null; row.NextSyncAt = null;
            }
            await SaveOwnedAsync(row, lease, ct);
        }
        catch (Exception e)
        {
            if (checkpoint is not null) row.ManagedEventsJson = JsonSerializer.Serialize(checkpoint);
            row.LastError = e is CalendarRemoteException remote ? remote.Reason : e is CryptographicException ? "Reconnect" : "GoogleUnavailable";
            row.NeedsReconnect = row.LastError is "Reconnect" or "ConsentRequired" or "PermissionDenied" or "CalendarMissing";
            if (row.LastError == "CalendarMissing") { row.CalendarId = null; row.ManagedEventsJson = "{}"; }
            row.NextSyncAt = row.LastError == "RateLimited" ? Now.AddMinutes(15) : Now.AddSeconds(30);
            using var cleanup = new CancellationTokenSource(TimeSpan.FromSeconds(10));
            await SaveOwnedAsync(row, lease, cleanup.Token);
            logger.LogWarning("Calendar synchronization {ConnectionId} deferred ({Reason}).", row.Id, row.LastError);
        }
        finally { await ReleaseAsync(row.Id, lease); }
        return true;
    }
    // A connection that was reconnected (new stored credentials) or disconnected is no longer skipped.
    private async Task ForgetReconnectedAsync(CancellationToken token)
    {
        if (unreadable.IsEmpty) return;
        var ids = unreadable.Keys.ToArray();
        var current = await db.GoogleCalendarConnections.AsNoTracking().Where(x => ids.Contains(x.Id))
            .Select(x => new { x.Id, x.ProtectedRefreshToken }).ToListAsync(token);
        foreach (var id in ids)
        {
            var stored = current.FirstOrDefault(x => x.Id == id)?.ProtectedRefreshToken;
            if (stored is null || GoogleCalendarEvent.Hash(stored) != unreadable.GetValueOrDefault(id)) unreadable.TryRemove(id, out _);
        }
    }
    private async Task<DateTimeOffset> ClaimAsync(long id, CancellationToken token, bool ignorePending = false)
    {
        var now = Now; var lease = now.AddMinutes(3);
        if (await db.GoogleCalendarConnections.Where(x => x.Id == id && (ignorePending || x.PendingExpiresAt == null || x.PendingExpiresAt <= now) && (x.LeaseUntil == null || x.LeaseUntil <= now))
                .ExecuteUpdateAsync(u => u.SetProperty(x => x.LeaseUntil, lease), token) == 0) throw Busy();
        return lease;
    }
    private static ConflictException Busy() => new("Calendar sync is already in progress. Try again shortly.", "CALENDAR_BUSY");
    private async Task SaveOwnedAsync(GoogleCalendarConnection row, DateTimeOffset lease, CancellationToken token)
    {
        var updatedAt = Now;
        if (await db.GoogleCalendarConnections.Where(x => x.Id == row.Id && x.LeaseUntil == lease)
            .ExecuteUpdateAsync(u => u.SetProperty(x => x.ProtectedRefreshToken, row.ProtectedRefreshToken)
                .SetProperty(x => x.GoogleSubject, row.GoogleSubject).SetProperty(x => x.AccountEmail, row.AccountEmail)
                .SetProperty(x => x.ConnectionKey, row.ConnectionKey).SetProperty(x => x.CalendarId, row.CalendarId)
                .SetProperty(x => x.ManagedEventsJson, row.ManagedEventsJson).SetProperty(x => x.LastSyncedAt, row.LastSyncedAt)
                .SetProperty(x => x.LastError, row.LastError).SetProperty(x => x.NeedsReconnect, row.NeedsReconnect)
                .SetProperty(x => x.LastMeetError, row.LastMeetError)
                // A committed timetable change during a Google request must survive this checkpoint.
                .SetProperty(x => x.NextSyncAt, x => x.ChangeVersion != row.ChangeVersion && row.LastError == null
                    && row.ProtectedRefreshToken != null ? updatedAt : row.NextSyncAt)
                .SetProperty(x => x.PendingStateHash, (string?)null)
                .SetProperty(x => x.ProtectedVerifier, (string?)null).SetProperty(x => x.PendingExpiresAt, (DateTimeOffset?)null)
                .SetProperty(x => x.UpdatedAt, updatedAt), token) == 0) throw Busy();
    }
    private async Task ReleaseAsync(long id, DateTimeOffset lease)
    {
        using var cleanup = new CancellationTokenSource(TimeSpan.FromSeconds(10));
        await db.GoogleCalendarConnections.Where(x => x.Id == id && x.LeaseUntil == lease)
            .ExecuteUpdateAsync(u => u.SetProperty(x => x.LeaseUntil, (DateTimeOffset?)null)
                .SetProperty(x => x.PendingStateHash, (string?)null).SetProperty(x => x.ProtectedVerifier, (string?)null)
                .SetProperty(x => x.PendingExpiresAt, (DateTimeOffset?)null), cleanup.Token);
    }
}
