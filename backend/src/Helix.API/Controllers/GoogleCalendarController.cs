using Helix.Application.Contracts.Services;
using Helix.Application.Features.GoogleCalendar;
using Helix.Shared.Constants;
using MediatR;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace Helix.API.Controllers;

[Route("api/google-calendar")]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
[Authorize(Roles = Roles.Admin + "," + Roles.Coordinator + "," + Roles.Mentor + "," + Roles.Student)]
public sealed class GoogleCalendarController(ISender sender) : BaseApiController
{
    private string CookieName => Request.IsHttps ? "__Host-helix-calendar-oauth" : "helix.calendar.oauth";
    private string CookiePath => Request.IsHttps ? "/" : "/api/google-calendar/callback";
    [HttpGet("status")]
    public async Task<IActionResult> Status(CancellationToken token) => Ok(await sender.Send(new CalendarRequest(CalendarOperation.Status), token));

    [HttpPost("connect")]
    [EnableRateLimiting(RateLimitingPolicies.Auth)]
    public async Task<IActionResult> Connect([FromQuery] bool switchAccount = false, [FromQuery] long? meetSessionId = null,
        [FromQuery] bool afterGoogleSignIn = false, CancellationToken token = default)
    {
        var result = (GoogleCalendarAuthorization)await sender.Send(new CalendarRequest(CalendarOperation.Connect, SessionId: meetSessionId, SwitchAccount: switchAccount,
            AfterGoogleSignIn: afterGoogleSignIn), token);
        Response.Cookies.Append(CookieName, result.Correlation, new CookieOptions
        {
            HttpOnly = true, Secure = Request.IsHttps, SameSite = SameSiteMode.Lax,
            Path = CookiePath, MaxAge = TimeSpan.FromMinutes(10), IsEssential = true
        });
        Response.Headers.CacheControl = "no-store";
        return Ok(new { authorizationUrl = result.Url });
    }

    [AllowAnonymous]
    [HttpGet("callback")]
    [EnableRateLimiting(RateLimitingPolicies.Auth)]
    public async Task<IActionResult> Callback(string? code, string? state, string? error, CancellationToken token)
    {
        var correlation = Request.Cookies[CookieName];
        Response.Cookies.Delete(CookieName, new CookieOptions { Path = CookiePath, Secure = Request.IsHttps, SameSite = SameSiteMode.Lax });
        Response.Headers.CacheControl = "no-store";
        Response.Headers["Referrer-Policy"] = "no-referrer";
        var result = (GoogleCalendarCallback)await sender.Send(new CalendarRequest(CalendarOperation.Callback, code, state, correlation, error), token);
        return Redirect(result.RedirectUrl);
    }

    [HttpPost("sync")]
    [EnableRateLimiting(RateLimitingPolicies.Auth)]
    public async Task<IActionResult> Sync(CancellationToken token) => Accepted(await sender.Send(new CalendarRequest(CalendarOperation.Sync), token));

    [HttpPost("sessions/{sessionId:long}/meet")]
    [Authorize(Roles = Roles.Mentor)]
    [EnableRateLimiting(RateLimitingPolicies.Auth)]
    public async Task<IActionResult> CreateSessionMeet(long sessionId, CancellationToken token) =>
        Ok(await sender.Send(new CalendarRequest(CalendarOperation.CreateMeet, SessionId: sessionId), token));

    [HttpDelete("connection")]
    [EnableRateLimiting(RateLimitingPolicies.Auth)]
    public async Task<IActionResult> Disconnect(CancellationToken token) => Ok(await sender.Send(new CalendarRequest(CalendarOperation.Disconnect), token));
}
