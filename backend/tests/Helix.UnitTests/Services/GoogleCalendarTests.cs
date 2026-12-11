using System.Security.Cryptography;
using System.Globalization;
using System.Net;
using System.Text;
using System.Text.Json;
using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.Infrastructure.Options;
using Helix.Infrastructure.Persistence;
using Helix.Infrastructure.Services;
using Helix.Application.Features.GoogleCalendar;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging.Abstractions;
using Helix.API.Controllers;
using Helix.Application.Contracts.Services;
using MediatR;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Moq;

namespace Helix.UnitTests.Services;

public sealed class GoogleCalendarTests
{
    [Theory]
    [InlineData("https", "__Host-helix-calendar-oauth", "/")]
    [InlineData("http", "helix.calendar.oauth", "/api/google-calendar/callback")]
    public async Task Authorization_cookie_is_HttpOnly_and_host_bound_on_HTTPS(string scheme, string name, string path)
    {
        var sender = new Mock<ISender>();
        sender.Setup(s => s.Send(It.IsAny<CalendarRequest>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(new GoogleCalendarAuthorization("https://accounts.google.com/o/oauth2/v2/auth", "private-correlation"));
        var http = new DefaultHttpContext(); http.Request.Scheme = scheme;
        var controller = new GoogleCalendarController(sender.Object) { ControllerContext = new() { HttpContext = http } };
        var result = Assert.IsType<OkObjectResult>(await controller.Connect(default));
        var cookie = http.Response.Headers.SetCookie.ToString();
        Assert.Contains(name + "=", cookie); Assert.Contains("path=" + path, cookie);
        Assert.Contains("httponly", cookie, StringComparison.OrdinalIgnoreCase);
        Assert.Contains("samesite=lax", cookie, StringComparison.OrdinalIgnoreCase);
        if (scheme == "https") Assert.Contains("secure", cookie, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("private-correlation", JsonSerializer.Serialize(result.Value));
    }

    [Fact]
    public void Authorization_requests_minimum_scope_with_PKCE_and_no_secret_in_URL()
    {
        var uri = new Uri(GoogleCalendarOAuth.Url(Options, "random-state", new string('v', 86)));
        var query = QueryHelpers.ParseQuery(uri.Query);
        Assert.Equal("accounts.google.com", uri.Host);
        Assert.Equal("S256", query["code_challenge_method"]);
        Assert.Equal(43, query["code_challenge"].ToString().Length);
        Assert.Equal("offline", query["access_type"]);
        Assert.Equal("random-state", query["state"]);
        Assert.Equal("openid email " + GoogleCalendarOptions.Scope, query["scope"]);
        Assert.Equal(Options.RedirectUri, query["redirect_uri"]);
        Assert.DoesNotContain("client_secret", query.Keys);
    }

    [Fact]
    public void Callback_requests_do_not_print_secrets()
    {
        var request = new CalendarRequest(CalendarOperation.Callback, "private-code", "private-state", "private-cookie");
        Assert.DoesNotContain("private", request.ToString());
    }

    [Fact]
    public void A_partial_separate_OAuth_client_does_not_fall_back_to_an_unrelated_secret()
    {
        var config = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string,string?>
        {
            ["GoogleCalendar:Enabled"] = "true", ["GoogleCalendar:ClientId"] = "separate-client",
            ["Google:ClientSecret"] = "sign-in-secret", ["GoogleCalendar:RedirectUri"] = Options.RedirectUri,
            ["FrontendBaseUrl"] = Options.FrontendBaseUrl
        }).Build();
        var settings = GoogleCalendarOptions.Read(config);
        Assert.False(settings.Available); Assert.Equal("", settings.ClientSecret);
    }

    private static readonly GoogleCalendarOptions Options = new()
    {
        Enabled = true, ClientId = "test.apps.googleusercontent.com", ClientSecret = "test-only",
        RedirectUri = "http://localhost:5250/api/google-calendar/callback", FrontendBaseUrl = "http://localhost:5173"
    };

    [Theory]
    [InlineData(UserRole.Admin, 3)]
    [InlineData(UserRole.Coordinator, 3)]
    [InlineData(UserRole.Mentor, 1)]
    [InlineData(UserRole.Student, 1)]
    public void Sync_uses_exact_timetable_visibility(UserRole role, int count)
    {
        var active = new Class { Id = 1, Enrollments = [new Enrollment { StudentId = 7, Status = EnrollmentStatus.Active }] };
        var transferred = new Class { Id = 2, Enrollments = [new Enrollment { StudentId = 7, Status = EnrollmentStatus.Transferred }] };
        var sessions = new[]
        {
            new Session { Id = 1, MentorId = 7, Class = active },
            new Session { Id = 2, MentorId = 8, Class = transferred },
            new Session { Id = 3, MentorId = 8, Class = new Class() }
        }.AsQueryable();
        var visible = SessionReadScope.Apply(sessions, new(7, role, UserStatus.Active)).ToList();
        Assert.Equal(count, visible.Count);
        if (count == 1) Assert.Equal(1, visible[0].Id);
    }

    [Fact]
    public void Roles_without_a_timetable_are_forbidden() => Assert.Throws<ForbiddenAccessException>(() =>
        SessionReadScope.Apply(Array.Empty<Session>().AsQueryable(), new(7, UserRole.HopeSchoolRepresentative, UserStatus.Active)));

    [Fact]
    public void Event_ids_are_stable_isolated_and_valid_base32hex()
    {
        var id = GoogleCalendarEvent.Id("connection-a", 42);
        Assert.Matches("^[0-9a-f]{64}$", id);
        Assert.Equal(id, GoogleCalendarEvent.Id("connection-a", 42));
        Assert.NotEqual(id, GoogleCalendarEvent.Id("connection-b", 42));
        Assert.NotEqual(id, GoogleCalendarEvent.Id("connection-a", 43));
    }

    [Theory]
    [InlineData("vi-VN", UserRole.Student, "/student/classes/12/sessions/42")]
    [InlineData("th-TH", UserRole.Mentor, "/mentor/classes/12/sessions/42")]
    [InlineData("fi-FI", UserRole.Coordinator, "/coordinator/timetable?week=2026-11-24")]
    [InlineData("en-US", UserRole.Admin, "/admin/timetable?week=2026-11-24")]
    public void Event_times_and_deep_links_preserve_Vietnam_time(string culture, UserRole role, string path)
    {
        var previous = CultureInfo.CurrentCulture;
        try
        {
            CultureInfo.CurrentCulture = new(culture);
            var lesson = new CalendarLesson(42, 12, "AWR-01", "Reading", "Mentor", new(2026, 11, 24), new(17, 0), new(18, 0));
            var json = JsonSerializer.SerializeToElement(GoogleCalendarEvent.Body(lesson, "owner", "https://helix.example", role));
            Assert.Equal("2026-11-24T17:00:00+07:00", json.GetProperty("start").GetProperty("dateTime").GetString());
            Assert.Equal("Asia/Ho_Chi_Minh", json.GetProperty("end").GetProperty("timeZone").GetString());
            Assert.Equal("https://helix.example" + path, json.GetProperty("source").GetProperty("url").GetString());
            Assert.Equal("owner", json.GetProperty("extendedProperties").GetProperty("private").GetProperty("helixOwner").GetString());
            Assert.False(json.TryGetProperty("attendees", out _));
            Assert.False(json.TryGetProperty("conferenceData", out _));
            Assert.Equal(15, json.GetProperty("reminders").GetProperty("overrides")[0].GetProperty("minutes").GetInt32());
        }
        finally { CultureInfo.CurrentCulture = previous; }
    }

    [Theory]
    [InlineData("https://helix.example", true)]
    [InlineData("http://localhost:5173", true)]
    [InlineData("http://helix.example", false)]
    [InlineData("javascript:alert(1)", false)]
    [InlineData("https://user:pass@helix.example", false)]
    [InlineData("https://helix.example?next=evil", false)]
    public void Redirect_configuration_rejects_insecure_or_ambiguous_urls(string url, bool expected) =>
        Assert.Equal(expected, GoogleCalendarOptions.IsSafeUrl(url));

    [Fact]
    public async Task Invalid_or_missing_callback_correlation_does_not_access_database_or_Google()
    {
        using var db = new ApplicationDbContext(new DbContextOptionsBuilder<ApplicationDbContext>()
            .UseNpgsql("Host=127.0.0.1;Port=1;Database=not_used;Username=none;Password=none").Options);
        var transport = new FakeHttp(_ => throw new InvalidOperationException("Google must not be called"));
        using var http = new HttpClient(transport);
        var service = new GoogleCalendarService(db, Options, new(http, Options), new EphemeralDataProtectionProvider(), NullLogger<GoogleCalendarService>.Instance);
        Assert.Equal("http://localhost:5173/login?googleCalendar=error", (await service.CompleteAsync("code", "state", null, null, default)).RedirectUrl);
        Assert.Equal("http://localhost:5173/login?googleCalendar=error", (await service.CompleteAsync("code", new string('a', 129), "cookie", null, default)).RedirectUrl);
        Assert.Equal(0, transport.Count);
    }

    [Fact]
    public async Task Disabled_integration_has_honest_status_without_reading_missing_schema()
    {
        using var db = new ApplicationDbContext(new DbContextOptionsBuilder<ApplicationDbContext>()
            .UseNpgsql("Host=127.0.0.1;Port=1;Database=not_used;Username=none;Password=none").Options);
        using var http = new HttpClient(new FakeHttp(_ => throw new Exception()));
        var settings = new GoogleCalendarOptions();
        var service = new GoogleCalendarService(db, settings, new(http, settings), new EphemeralDataProtectionProvider(), NullLogger<GoogleCalendarService>.Instance);
        foreach (var role in new[] { UserRole.Admin, UserRole.Coordinator, UserRole.Mentor, UserRole.Student })
        {
            var status = await service.StatusAsync(new(1, role, UserStatus.Active), default);
            Assert.False(status.Available); Assert.False(status.Connected); Assert.Equal("Unavailable", status.Phase);
        }
        await Assert.ThrowsAsync<ForbiddenAccessException>(() => service.StatusAsync(new(1, UserRole.Student, UserStatus.Inactive), default));
    }

    [Fact]
    public async Task Existing_event_conflict_is_updated_instead_of_inserting_a_duplicate()
    {
        var transport = new FakeHttp(request => request.Method == HttpMethod.Post
            ? new(HttpStatusCode.Conflict) : Json(HttpStatusCode.OK, "{\"etag\":\"new-etag\"}"));
        using var http = new HttpClient(transport);
        var client = new GoogleCalendarClient(http, Options);
        Assert.Equal("new-etag", await client.UpsertAsync("calendar", "ab123", new { id = "ab123" }, false, "secret-access", default));
        Assert.Equal(2, transport.Count);
        Assert.Equal([HttpMethod.Post, HttpMethod.Patch], transport.Methods);
        Assert.All(transport.Authorization, value => Assert.Equal("Bearer secret-access", value));
    }

    [Theory]
    [InlineData(HttpStatusCode.NotFound)]
    [InlineData(HttpStatusCode.Gone)]
    public async Task Removed_events_can_be_deleted_again_safely(HttpStatusCode code)
    {
        using var http = new HttpClient(new FakeHttp(_ => new(code)));
        await new GoogleCalendarClient(http, Options).DeleteAsync("calendar", "ab123", "access", default);
    }

    [Fact]
    public async Task Revoked_refresh_token_requires_reconnection_without_exposing_upstream_details()
    {
        using var http = new HttpClient(new FakeHttp(_ => Json(HttpStatusCode.BadRequest, "{\"error\":\"invalid_grant\",\"error_description\":\"private-details\"}")));
        var error = await Assert.ThrowsAsync<CalendarRemoteException>(() => new GoogleCalendarClient(http, Options).RefreshAsync("private-token", default));
        Assert.Equal("Reconnect", error.Reason); Assert.DoesNotContain("private", error.Message);
    }

    [Fact]
    public async Task Managed_events_are_paginated_and_scoped_to_the_current_connection()
    {
        var paths = new List<string>();
        var transport = new FakeHttp(request =>
        {
            paths.Add(request.RequestUri!.ToString());
            return request.RequestUri.Query.Contains("pageToken=")
                ? Json(HttpStatusCode.OK, "{\"items\":[{\"id\":\"b\",\"etag\":\"two\"}]}")
                : Json(HttpStatusCode.OK, "{\"nextPageToken\":\"next\",\"items\":[{\"id\":\"a\",\"etag\":\"one\"}]}");
        });
        using var http = new HttpClient(transport);
        var result = await new GoogleCalendarClient(http, Options).ListAsync("calendar", "owner", "access", default);
        Assert.Equal(2, result.Count);
        Assert.All(paths, path => Assert.Contains("privateExtendedProperty=helixOwner%3Downer", path));
    }

    [Theory]
    [InlineData(UserRole.Mentor, 7, null, true)]
    [InlineData(UserRole.Student, 7, null, false)]
    [InlineData(UserRole.Admin, 7, null, false)]
    [InlineData(UserRole.Mentor, 8, null, false)]
    [InlineData(UserRole.Mentor, 7, "https://meet.example/existing", false)]
    public void Meet_creation_requires_own_upcoming_slot_without_existing_link(UserRole role, long mentorId, string? link, bool expected)
    {
        var lesson = new CalendarLesson(1, 2, "Class", null, "Mentor", new(2026, 11, 24), new(17, 0), new(18, 0), mentorId, link);
        Assert.Equal(expected, GoogleCalendarEvent.NeedsMeet(lesson, role, 7, new(2026, 11, 24, 9, 0, 0, TimeSpan.Zero)));
        Assert.False(GoogleCalendarEvent.NeedsMeet(lesson, role, 7, new(2026, 11, 24, 12, 0, 0, TimeSpan.Zero)));
    }

    [Fact]
    public async Task Meet_pending_does_not_request_a_second_conference()
    {
        var transport = new FakeHttp(_ => Json(HttpStatusCode.OK, """{"conferenceData":{"createRequest":{"status":{"statusCode":"pending"}}}}"""));
        using var http = new HttpClient(transport);
        var result = await new GoogleCalendarClient(http, Options).EnsureMeetAsync("calendar", "ab123", "access", default);
        Assert.True(result.Pending); Assert.Equal(1, transport.Count);
    }

    [Fact]
    public async Task Upsert_with_meet_creates_event_and_meet_link_in_one_roundtrip()
    {
        string? body = null; string? query = null;
        var transport = new FakeHttp(request =>
        {
            body = request.Content!.ReadAsStringAsync().GetAwaiter().GetResult();
            query = request.RequestUri!.Query;
            return Json(HttpStatusCode.OK, """{"etag":"e1","hangoutLink":"https://meet.google.com/fast-meet-xyz"}""");
        });
        using var http = new HttpClient(transport);
        var lesson = new CalendarLesson(42, 7, "AWR-01", "Lesson 1", "Mentor", new(2026, 12, 13), new(7, 0), new(9, 0), 5);
        var createBody = GoogleCalendarEvent.BodyWithMeet(lesson, "conn1", "http://localhost:5173", UserRole.Mentor);
        var patchBody = GoogleCalendarEvent.Body(lesson, "conn1", "http://localhost:5173", UserRole.Mentor);
        var result = await new GoogleCalendarClient(http, Options).UpsertWithMeetAsync("calendar", "ab123", createBody, patchBody, false, "access", default);
        Assert.Equal("e1", result.ETag);
        Assert.Equal("https://meet.google.com/fast-meet-xyz", result.Meet.Url);
        Assert.Equal(1, transport.Count);
        Assert.Equal([HttpMethod.Post], transport.Methods);
        Assert.Contains("conferenceDataVersion=1", query);
        Assert.Contains("hangoutsMeet", body);
    }

    [Fact]
    public async Task Meet_is_requested_by_patch_with_stable_request_id_and_preserves_existing_events()
    {
        string? body = null; string? query = null;
        var transport = new FakeHttp(request =>
        {
            if (request.Method == HttpMethod.Get) return Json(HttpStatusCode.OK, "{}");
            body = request.Content!.ReadAsStringAsync().GetAwaiter().GetResult(); query = request.RequestUri!.Query;
            return Json(HttpStatusCode.OK, """{"hangoutLink":"https://meet.google.com/abc-defg-hij"}""");
        });
        using var http = new HttpClient(transport);
        var result = await new GoogleCalendarClient(http, Options).EnsureMeetAsync("calendar", "ab123", "access", default);
        Assert.Equal("https://meet.google.com/abc-defg-hij", result.Url);
        Assert.Equal([HttpMethod.Get, HttpMethod.Patch], transport.Methods);
        Assert.Contains("conferenceDataVersion=1", query); Assert.Contains("helix-meet-ab123", body);
        Assert.DoesNotContain("start", body); Assert.DoesNotContain("attendees", body);
    }

    [Theory]
    [InlineData("https://evil.example/meet", null)]
    [InlineData("https://meet.google.com@evil.example/path", null)]
    [InlineData("https://meet.google.com/abc-defg-hij", "https://meet.google.com/abc-defg-hij")]
    public async Task Existing_meet_link_is_validated_before_it_can_be_saved(string url, string? expected)
    {
        using var http = new HttpClient(new FakeHttp(request => Json(HttpStatusCode.OK,
            JsonSerializer.Serialize(new { hangoutLink = url, conferenceData = new { createRequest = new { status = new { statusCode = "failure" } } } }))));
        var result = await new GoogleCalendarClient(http, Options).EnsureMeetAsync("calendar", "ab123", "access", default);
        Assert.Equal(expected, result.Url);
    }

    [Fact]
    public async Task Calendar_rate_limit_403_is_retried_without_requesting_reconnection()
    {
        var calls = 0;
        var transport = new FakeHttp(_ => ++calls == 1
            ? Json(HttpStatusCode.Forbidden, """{"error":{"errors":[{"reason":"userRateLimitExceeded"}]}}""")
            : Json(HttpStatusCode.OK, """{"items":[]}"""));
        using var http = new HttpClient(transport);
        Assert.Empty(await new GoogleCalendarClient(http, Options).ListAsync("calendar", "owner", "access", default));
        Assert.Equal(2, transport.Count);
    }

    [Fact]
    public async Task Real_permission_denial_is_not_retried_or_confused_with_quota()
    {
        var transport = new FakeHttp(_ => Json(HttpStatusCode.Forbidden, """{"error":{"errors":[{"reason":"forbidden"}]}}"""));
        using var http = new HttpClient(transport);
        var error = await Assert.ThrowsAsync<CalendarRemoteException>(() => new GoogleCalendarClient(http, Options).ListAsync("calendar", "owner", "access", default));
        Assert.Equal("PermissionDenied", error.Reason); Assert.Equal(1, transport.Count);
    }

    [Theory]
    [InlineData("verifier-only", "verifier-only", null)]
    [InlineData("abc|meet:42", "abc", 42L)]
    [InlineData("abc|meet:0", "abc", null)]
    [InlineData("abc|meet:-5", "abc", null)]
    [InlineData("abc|meet:not-a-number", "abc", null)]
    public void Meet_target_travels_inside_the_protected_verifier(string raw, string verifier, long? session)
    {
        var (readVerifier, readSession) = GoogleCalendarService.UnpackVerifier(raw);
        Assert.Equal(verifier, readVerifier);
        Assert.Equal(session, readSession);
    }

    [Theory]
    [InlineData(UserRole.Student)]
    [InlineData(UserRole.Coordinator)]
    [InlineData(UserRole.Admin)]
    public async Task Only_mentors_can_start_a_Meet_connection_and_no_database_is_touched(UserRole role)
    {
        using var db = new ApplicationDbContext(new DbContextOptionsBuilder<ApplicationDbContext>()
            .UseNpgsql("Host=127.0.0.1;Port=1;Database=not_used;Username=none;Password=none").Options);
        var transport = new FakeHttp(_ => throw new InvalidOperationException("Google must not be called"));
        using var http = new HttpClient(transport);
        var service = new GoogleCalendarService(db, Options, new(http, Options), new EphemeralDataProtectionProvider(), NullLogger<GoogleCalendarService>.Instance);
        await Assert.ThrowsAsync<ForbiddenAccessException>(() => service.BeginAsync(new(1, role, UserStatus.Active), false, 42, default));
        Assert.Equal(0, transport.Count);
    }

    [Fact]
    public async Task Connect_passes_switch_account_and_meet_session_to_the_handler()
    {
        CalendarRequest? sent = null;
        var sender = new Mock<ISender>();
        sender.Setup(s => s.Send(It.IsAny<CalendarRequest>(), It.IsAny<CancellationToken>()))
            .Callback<object, CancellationToken>((request, _) => sent = (CalendarRequest)request)
            .ReturnsAsync(new GoogleCalendarAuthorization("https://accounts.google.com/o/oauth2/v2/auth", "correlation"));
        var controller = new GoogleCalendarController(sender.Object) { ControllerContext = new() { HttpContext = new DefaultHttpContext() } };
        await controller.Connect(switchAccount: true, meetSessionId: 42);
        Assert.NotNull(sent);
        Assert.Equal(CalendarOperation.Connect, sent!.Operation);
        Assert.True(sent.SwitchAccount);
        Assert.Equal(42, sent.SessionId);
    }

    [Fact]
    public void Reconnecting_preselects_the_linked_account_and_still_asks_for_consent()
    {
        var hinted = QueryHelpers.ParseQuery(new Uri(GoogleCalendarOAuth.Url(Options, "state", "verifier", "student1@helix.com")).Query);
        Assert.Equal("student1@helix.com", hinted["login_hint"].ToString());
        Assert.Equal("consent", hinted["prompt"].ToString());
        Assert.Equal("offline", hinted["access_type"].ToString());

        var chooser = QueryHelpers.ParseQuery(new Uri(GoogleCalendarOAuth.Url(Options, "state", "verifier")).Query);
        Assert.False(chooser.ContainsKey("login_hint"));
        Assert.Equal("consent select_account", chooser["prompt"].ToString());
    }

    private static GoogleCalendarOptions WithKey(string key) => new()
    {
        Enabled = true, ClientId = Options.ClientId, ClientSecret = Options.ClientSecret,
        RedirectUri = Options.RedirectUri, FrontendBaseUrl = Options.FrontendBaseUrl, TokenKey = key
    };

    [Fact]
    public void Shared_token_key_lets_every_server_on_the_database_read_the_same_connection()
    {
        var key = Convert.ToBase64String(Enumerable.Range(1, 32).Select(i => (byte)i).ToArray());
        // Two servers: same shared key, different DataProtection key rings (the deployed API and a local API).
        var deployed = new GoogleCalendarTokenProtector(WithKey(key), new EphemeralDataProtectionProvider());
        var local = new GoogleCalendarTokenProtector(WithKey(key), new EphemeralDataProtectionProvider());
        var stored = deployed.Protect("refresh-token");
        Assert.StartsWith("g1:", stored);
        Assert.DoesNotContain("refresh-token", stored);
        Assert.Equal("refresh-token", local.Unprotect(stored));
        Assert.False(local.NeedsUpgrade(stored));
        Assert.NotEqual(stored, deployed.Protect("refresh-token"));
    }

    [Fact]
    public void Credentials_from_before_the_shared_key_are_still_read_and_marked_for_rewrite()
    {
        var provider = new EphemeralDataProtectionProvider();
        var before = new GoogleCalendarTokenProtector(Options, provider).Protect("refresh-token");
        var after = new GoogleCalendarTokenProtector(WithKey(Convert.ToBase64String(new byte[32])), provider);
        Assert.Equal("refresh-token", after.Unprotect(before));
        Assert.True(after.NeedsUpgrade(before));
        Assert.False(new GoogleCalendarTokenProtector(Options, provider).NeedsUpgrade(before));
    }

    [Fact]
    public void A_different_key_or_an_altered_value_is_never_read_as_a_token()
    {
        var stored = new GoogleCalendarTokenProtector(WithKey(Convert.ToBase64String(new byte[32])), new EphemeralDataProtectionProvider()).Protect("refresh-token");
        var otherKey = new GoogleCalendarTokenProtector(WithKey(Convert.ToBase64String(Enumerable.Repeat((byte)7, 32).ToArray())), new EphemeralDataProtectionProvider());
        Assert.ThrowsAny<CryptographicException>(() => otherKey.Unprotect(stored));
        var noKey = new GoogleCalendarTokenProtector(Options, new EphemeralDataProtectionProvider());
        Assert.ThrowsAny<CryptographicException>(() => noKey.Unprotect(stored));
        Assert.ThrowsAny<CryptographicException>(() => noKey.Unprotect("g1:not-base64!"));
        // Written by another server's own key ring: unreadable here, which the worker skips instead of marking reconnect.
        var foreign = new GoogleCalendarTokenProtector(Options, new EphemeralDataProtectionProvider()).Protect("refresh-token");
        Assert.ThrowsAny<CryptographicException>(() => noKey.Unprotect(foreign));
    }

    [Theory]
    [InlineData("", true)]
    [InlineData("AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=", true)]
    [InlineData("too-short", false)]
    [InlineData("AAAA", false)]
    public void An_invalid_token_key_keeps_the_integration_off_instead_of_writing_unreadable_tokens(string key, bool available) =>
        Assert.Equal(available, WithKey(key).Available);

    [Fact]
    public async Task Token_endpoint_non_json_error_returns_google_unavailable()
    {
        var transport = new FakeHttp(_ => new HttpResponseMessage(HttpStatusCode.BadGateway) { Content = new StringContent("<html>502 Bad Gateway</html>", Encoding.UTF8, "text/html") });
        using var http = new HttpClient(transport);
        var error = await Assert.ThrowsAsync<CalendarRemoteException>(() => new GoogleCalendarClient(http, Options).RefreshAsync("refresh", default));
        Assert.Equal("GoogleUnavailable", error.Reason);
    }

    [Fact]
    public async Task UpsertWithMeet_recreates_event_with_Meet_when_existing_event_was_deleted_remotely()
    {
        var transport = new FakeHttp(req =>
        {
            if (req.Method == HttpMethod.Patch)
                return Json(HttpStatusCode.NotFound, """{"error":{"code":404}}""");
            if (req.Method == HttpMethod.Post)
                return Json(HttpStatusCode.OK, """{"etag":"e-recreated","hangoutLink":"https://meet.google.com/abc-defg-hij"}""");
            throw new InvalidOperationException("Unexpected method: " + req.Method);
        });
        using var http = new HttpClient(transport);
        var client = new GoogleCalendarClient(http, Options);
        var result = await client.UpsertWithMeetAsync("cal-1", "evt-1", new { id = "evt-1" }, new { summary = "A" }, exists: true, "access-token", default);

        Assert.Equal("e-recreated", result.ETag);
        Assert.Equal("https://meet.google.com/abc-defg-hij", result.Meet.Url);
        Assert.Equal([HttpMethod.Patch, HttpMethod.Post], transport.Methods);
    }

    private static HttpResponseMessage Json(HttpStatusCode code, string json) => new(code) { Content = new StringContent(json, Encoding.UTF8, "application/json") };
    private sealed class FakeHttp(Func<HttpRequestMessage,HttpResponseMessage> respond) : HttpMessageHandler
    {
        public int Count { get; private set; }
        public List<HttpMethod> Methods { get; } = [];
        public List<string?> Authorization { get; } = [];
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            Count++; Methods.Add(request.Method); Authorization.Add(request.Headers.Authorization?.ToString());
            return Task.FromResult(respond(request));
        }
    }
}
