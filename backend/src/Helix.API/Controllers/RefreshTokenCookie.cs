namespace Helix.API.Controllers;

/// <summary>
/// The HttpOnly refresh-token cookie, shared by sign-in (<see cref="AuthController"/>) and the
/// account endpoints that renew the current session (<see cref="AccountController"/>), so both
/// always write the same cookie.
/// </summary>
internal static class RefreshTokenCookie
{
    public const string Name = "refreshToken";

    public static void Append(HttpResponse response, string refreshToken, DateTimeOffset expiresAt, bool secure)
    {
        response.Cookies.Append(Name, refreshToken, new CookieOptions
        {
            HttpOnly = true,
            Secure = secure,
            SameSite = SameSiteMode.Lax,
            Expires = expiresAt.UtcDateTime,
            Path = "/"
        });
    }

    public static void Delete(HttpResponse response, bool secure)
    {
        response.Cookies.Delete(Name, new CookieOptions
        {
            HttpOnly = true,
            Secure = secure,
            SameSite = SameSiteMode.Lax,
            Path = "/"
        });
    }

    // refresh_tokens.ip_address / user_agent are varchar(45) / varchar(500); headers are client-controlled.
    public static string? ClientIpAddress(HttpContext context) =>
        AuthController.Truncate(context.Connection.RemoteIpAddress?.ToString(), 45);

    public static string? ClientUserAgent(HttpRequest request) =>
        AuthController.Truncate(request.Headers.UserAgent.ToString(), AuthController.MaxUserAgentLength);
}
