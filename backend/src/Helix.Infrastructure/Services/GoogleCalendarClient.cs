using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Serialization;
using Google.Apis.Auth;
using Helix.Infrastructure.Options;

namespace Helix.Infrastructure.Services;

public sealed class CalendarRemoteException(string reason) : Exception(reason)
{
    public string Reason { get; } = reason;
}
public sealed record CalendarTokens(string AccessToken, string RefreshToken, string Subject, string Email);
public sealed record CalendarRemoteEvent(string Id, string ETag);
public sealed record CalendarMeet(string? Url, bool Pending, string? Error = null);
public sealed record CalendarUpsertMeetResult(string ETag, CalendarMeet Meet);

/// <summary>Fixed Google endpoints only; never logs authorization codes, bearer tokens or upstream bodies.</summary>
public sealed class GoogleCalendarClient(HttpClient http, GoogleCalendarOptions options)
{
    private const string Api = "https://www.googleapis.com/calendar/v3/";
    public async Task<CalendarTokens> ExchangeAsync(string code, string verifier, CancellationToken token)
    {
        using var response = await http.PostAsync("https://oauth2.googleapis.com/token", new FormUrlEncodedContent(new Dictionary<string, string>
        {
            ["client_id"] = options.ClientId, ["client_secret"] = options.ClientSecret,
            ["redirect_uri"] = options.RedirectUri, ["grant_type"] = "authorization_code",
            ["code"] = code, ["code_verifier"] = verifier
        }), token);
        using var json = await TokenJsonAsync(response, token);
        var root = json.RootElement;
        if (!root.TryGetProperty("scope", out var scopes) || !scopes.GetString()!.Split(' ').Contains(GoogleCalendarOptions.Scope)
            || !root.TryGetProperty("refresh_token", out var refresh) || string.IsNullOrWhiteSpace(refresh.GetString()))
            throw new CalendarRemoteException("ConsentRequired");
        var identity = await GoogleJsonWebSignature.ValidateAsync(root.GetProperty("id_token").GetString(),
            new GoogleJsonWebSignature.ValidationSettings { Audience = [options.ClientId] }).WaitAsync(token);
        if (!identity.EmailVerified || string.IsNullOrWhiteSpace(identity.Subject) || string.IsNullOrWhiteSpace(identity.Email))
            throw new CalendarRemoteException("ConsentRequired");
        return new(root.GetProperty("access_token").GetString()!, refresh.GetString()!, identity.Subject, identity.Email);
    }
    public async Task<string> RefreshAsync(string refreshToken, CancellationToken token)
    {
        using var response = await http.PostAsync("https://oauth2.googleapis.com/token", new FormUrlEncodedContent(new Dictionary<string,string>
        {
            ["client_id"] = options.ClientId, ["client_secret"] = options.ClientSecret,
            ["grant_type"] = "refresh_token", ["refresh_token"] = refreshToken
        }), token);
        using var json = await TokenJsonAsync(response, token);
        return json.RootElement.GetProperty("access_token").GetString()!;
    }
    private static async Task<JsonDocument> TokenJsonAsync(HttpResponseMessage response, CancellationToken token)
    {
        if (!response.IsSuccessStatusCode)
        {
            try
            {
                using var error = await JsonDocument.ParseAsync(await response.Content.ReadAsStreamAsync(token), cancellationToken:token);
                throw new CalendarRemoteException(error.RootElement.TryGetProperty("error", out var value) && value.GetString() == "invalid_grant" ? "Reconnect" : "GoogleUnavailable");
            }
            catch (JsonException) { throw new CalendarRemoteException("GoogleUnavailable"); }
        }
        return await JsonDocument.ParseAsync(await response.Content.ReadAsStreamAsync(token), cancellationToken:token);
    }
    public async Task RevokeAsync(string refreshToken, CancellationToken token)
    {
        using var response = await http.PostAsync("https://oauth2.googleapis.com/revoke", new FormUrlEncodedContent(new Dictionary<string,string> { ["token"] = refreshToken }), token);
        // An already-revoked token is also safely disconnected.
        if (!response.IsSuccessStatusCode && response.StatusCode != HttpStatusCode.BadRequest)
            throw new CalendarRemoteException("GoogleUnavailable");
    }
    public async Task<string> CreateCalendarAsync(string access, CancellationToken token)
    {
        using var response = await SendAsync(HttpMethod.Post, "calendars", access, new { summary = "HELIX", timeZone = "Asia/Ho_Chi_Minh", description = "Class timetable managed by HELIX. Edit lessons in HELIX; changes sync automatically." }, token);
        using var json = await JsonDocument.ParseAsync(await response.Content.ReadAsStreamAsync(token), cancellationToken:token);
        return json.RootElement.GetProperty("id").GetString()!;
    }
    public async Task<Dictionary<string,string>> ListAsync(string calendarId, string owner, string access, CancellationToken token)
    {
        var result = new Dictionary<string,string>();
        string? page = null;
        do
        {
            var path = $"calendars/{Uri.EscapeDataString(calendarId)}/events?maxResults=2500&showDeleted=false&privateExtendedProperty={Uri.EscapeDataString("helixOwner=" + owner)}";
            if (page is not null) path += "&pageToken=" + Uri.EscapeDataString(page);
            using var response = await SendAsync(HttpMethod.Get, path, access, null, token);
            using var json = await JsonDocument.ParseAsync(await response.Content.ReadAsStreamAsync(token), cancellationToken:token);
            if (json.RootElement.TryGetProperty("items", out var items))
                foreach (var item in items.EnumerateArray()) result[item.GetProperty("id").GetString()!] = item.GetProperty("etag").GetString()!;
            page = json.RootElement.TryGetProperty("nextPageToken", out var next) ? next.GetString() : null;
        } while (page is not null);
        return result;
    }
    public async Task<string> UpsertAsync(string calendarId, string eventId, object body, bool exists, string access, CancellationToken token)
    {
        var path = $"calendars/{Uri.EscapeDataString(calendarId)}/events";
        using var response = await SendAsync(exists ? HttpMethod.Patch : HttpMethod.Post, (exists ? path + "/" + eventId : path) + "?conferenceDataVersion=1",
            access, body, token, allowConflict: !exists, missingReason: "GoogleUnavailable");
        if (response.StatusCode == HttpStatusCode.Conflict)
            return await UpsertAsync(calendarId, eventId, body, true, access, token);
        using var json = await JsonDocument.ParseAsync(await response.Content.ReadAsStreamAsync(token), cancellationToken:token);
        return json.RootElement.GetProperty("etag").GetString()!;
    }
    public async Task DeleteAsync(string calendarId, string eventId, string access, CancellationToken token)
    {
        using var response = await SendAsync(HttpMethod.Delete, $"calendars/{Uri.EscapeDataString(calendarId)}/events/{eventId}", access, null, token, allowMissing:true);
    }
    public async Task<bool> SupportsMeetAsync(string calendarId, string access, CancellationToken token)
    {
        using var response = await SendAsync(HttpMethod.Get, $"calendars/{Uri.EscapeDataString(calendarId)}?fields=conferenceProperties", access, null, token);
        using var json = await JsonDocument.ParseAsync(await response.Content.ReadAsStreamAsync(token), cancellationToken: token);
        return json.RootElement.TryGetProperty("conferenceProperties", out var properties)
            && properties.TryGetProperty("allowedConferenceSolutionTypes", out var types)
            && types.EnumerateArray().Any(x => x.GetString() == "hangoutsMeet");
    }
    public async Task<CalendarMeet> EnsureMeetAsync(string calendarId, string eventId, string access, CancellationToken token)
    {
        var path = $"calendars/{Uri.EscapeDataString(calendarId)}/events/{eventId}";
        using var current = await SendAsync(HttpMethod.Get, path + "?fields=hangoutLink,conferenceData", access, null, token);
        using var data = await JsonDocument.ParseAsync(await current.Content.ReadAsStreamAsync(token), cancellationToken: token);
        var meet = ReadMeet(data.RootElement);
        if (meet.Url is not null || meet.Pending || meet.Error is not null) return meet;
        // PATCH only conference data: never drop the existing event or a conference already present.
        using var response = await SendAsync(HttpMethod.Patch, path + "?conferenceDataVersion=1", access, new
        {
            conferenceData = new { createRequest = new { requestId = "helix-meet-" + eventId,
                conferenceSolutionKey = new { type = "hangoutsMeet" } } }
        }, token);
        using var created = await JsonDocument.ParseAsync(await response.Content.ReadAsStreamAsync(token), cancellationToken: token);
        return ReadMeet(created.RootElement);
    }

    public async Task<CalendarMeet> GetMeetAsync(string calendarId, string eventId, string access, CancellationToken token)
    {
        var path = $"calendars/{Uri.EscapeDataString(calendarId)}/events/{eventId}";
        using var current = await SendAsync(HttpMethod.Get, path + "?fields=hangoutLink,conferenceData", access, null, token);
        using var data = await JsonDocument.ParseAsync(await current.Content.ReadAsStreamAsync(token), cancellationToken: token);
        return ReadMeet(data.RootElement);
    }

    /// <summary>Creates the event and Google Meet conference in one roundtrip when new, or patches cleanly when existing.</summary>
    public async Task<CalendarUpsertMeetResult> UpsertWithMeetAsync(string calendarId, string eventId, object createBodyWithMeet, object patchBody, bool exists, string access, CancellationToken token)
    {
        var basePath = $"calendars/{Uri.EscapeDataString(calendarId)}/events";
        if (!exists)
        {
            using var createRes = await SendAsync(HttpMethod.Post, basePath + "?conferenceDataVersion=1", access, createBodyWithMeet, token, allowConflict: true, missingReason: "GoogleUnavailable");
            if (createRes.StatusCode != HttpStatusCode.Conflict)
            {
                using var createdJson = await JsonDocument.ParseAsync(await createRes.Content.ReadAsStreamAsync(token), cancellationToken: token);
                var etag = createdJson.RootElement.GetProperty("etag").GetString()!;
                return new(etag, ReadMeet(createdJson.RootElement));
            }
        }
        var eventPath = $"{basePath}/{eventId}";
        using var patchRes = await SendAsync(HttpMethod.Patch, eventPath + "?conferenceDataVersion=1", access, patchBody, token, allowMissing: exists, missingReason: "GoogleUnavailable");
        if (exists && patchRes.StatusCode is HttpStatusCode.NotFound or HttpStatusCode.Gone)
        {
            using var recreated = await SendAsync(HttpMethod.Post, basePath + "?conferenceDataVersion=1", access, createBodyWithMeet, token, missingReason: "GoogleUnavailable");
            using var recreatedJson = await JsonDocument.ParseAsync(await recreated.Content.ReadAsStreamAsync(token), cancellationToken: token);
            var recreatedEtag = recreatedJson.RootElement.GetProperty("etag").GetString()!;
            return new(recreatedEtag, ReadMeet(recreatedJson.RootElement));
        }
        using var patchJson = await JsonDocument.ParseAsync(await patchRes.Content.ReadAsStreamAsync(token), cancellationToken: token);
        var updatedEtag = patchJson.RootElement.GetProperty("etag").GetString()!;
        var meet = ReadMeet(patchJson.RootElement);
        if (meet.Url is not null || meet.Pending || meet.Error is not null)
            return new(updatedEtag, meet);
        // Existing event had no conference yet: attach Meet directly without an extra GET roundtrip.
        using var confRes = await SendAsync(HttpMethod.Patch, eventPath + "?conferenceDataVersion=1", access, new
        {
            conferenceData = new
            {
                createRequest = new
                {
                    requestId = "helix-meet-" + eventId,
                    conferenceSolutionKey = new { type = "hangoutsMeet" }
                }
            }
        }, token);
        using var confJson = await JsonDocument.ParseAsync(await confRes.Content.ReadAsStreamAsync(token), cancellationToken: token);
        var finalEtag = confJson.RootElement.TryGetProperty("etag", out var tagProp) ? tagProp.GetString() ?? updatedEtag : updatedEtag;
        return new(finalEtag, ReadMeet(confJson.RootElement));
    }
    private static CalendarMeet ReadMeet(JsonElement value)
    {
        var url = value.TryGetProperty("hangoutLink", out var link) ? link.GetString() : null;
        if (Uri.TryCreate(url, UriKind.Absolute, out var uri) && uri.Scheme == "https" && uri.Host == "meet.google.com"
            && string.IsNullOrEmpty(uri.UserInfo) && string.IsNullOrEmpty(uri.Query) && string.IsNullOrEmpty(uri.Fragment))
            return new(uri.AbsoluteUri, false);
        var status = value.TryGetProperty("conferenceData", out var conference)
            && conference.TryGetProperty("createRequest", out var request) && request.TryGetProperty("status", out var state)
            && state.TryGetProperty("statusCode", out var code) ? code.GetString() : null;
        return new(null, status == "pending", status == "failure" ? "CreationFailed" : null);
    }
    private async Task<HttpResponseMessage> SendAsync(HttpMethod method, string path, string access, object? body, CancellationToken token, bool allowConflict = false, bool allowMissing = false, string missingReason = "CalendarMissing")
    {
        // Stable event IDs make event writes retryable. Calendar creation is not idempotent.
        var retryable = path != "calendars";
        for (var attempt = 0; ; attempt++)
        {
        using var request = new HttpRequestMessage(method, Api + path);
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", access);
        if (body is not null) request.Content = JsonContent.Create(body);
        HttpResponseMessage response;
        try { response = await http.SendAsync(request, token); }
        catch (Exception e) when (retryable && attempt < 2 && !token.IsCancellationRequested
            && e is HttpRequestException or TaskCanceledException)
        {
            await Task.Delay(TimeSpan.FromSeconds(1 << attempt), token); continue;
        }
        if (response.IsSuccessStatusCode || allowConflict && response.StatusCode == HttpStatusCode.Conflict
            || allowMissing && response.StatusCode is HttpStatusCode.NotFound or HttpStatusCode.Gone) return response;
        var limited = response.StatusCode == HttpStatusCode.TooManyRequests;
        if (response.StatusCode == HttpStatusCode.Forbidden)
        {
            try
            {
                using var detail = await JsonDocument.ParseAsync(await response.Content.ReadAsStreamAsync(token), cancellationToken: token);
                limited = detail.RootElement.TryGetProperty("error", out var error) && error.TryGetProperty("errors", out var errors)
                    && errors.EnumerateArray().Any(x => x.TryGetProperty("reason", out var r)
                        && r.GetString() is "rateLimitExceeded" or "userRateLimitExceeded" or "quotaExceeded");
            }
            catch (JsonException) { }
        }
        if (retryable && attempt < 2 && (limited || (int)response.StatusCode >= 500))
        {
            var delay = response.Headers.RetryAfter?.Delta ?? TimeSpan.FromSeconds((1 << attempt) + Random.Shared.NextDouble());
            if (delay <= TimeSpan.FromSeconds(5))
            {
                response.Dispose(); await Task.Delay(delay < TimeSpan.Zero ? TimeSpan.Zero : delay, token); continue;
            }
        }
        var reason = limited ? "RateLimited" : response.StatusCode switch
        {
            HttpStatusCode.Unauthorized => "Reconnect",
            HttpStatusCode.NotFound or HttpStatusCode.Gone => missingReason,
            HttpStatusCode.Forbidden => "PermissionDenied",
            HttpStatusCode.TooManyRequests => "RateLimited",
            _ => "GoogleUnavailable"
        };
        response.Dispose();
        throw new CalendarRemoteException(reason);
        }
    }
}
