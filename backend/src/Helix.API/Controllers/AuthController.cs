using Helix.Application.Features.Auth.Commands.ForgotPassword;
using Helix.Application.Features.Auth.Commands.GoogleLogin;
using Helix.Application.Features.Auth.Commands.Login;
using Helix.Application.Features.Auth.Commands.Logout;
using Helix.Application.Features.Auth.Commands.RefreshSession;
using Helix.Application.Features.Auth.Commands.ResetPassword;
using Helix.Application.Features.Auth.Commands.SetupPassword;
using Helix.Shared.Constants;
using MediatR;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace Helix.API.Controllers;

public record GoogleLoginRequest(string Credential);
public record SetupPasswordRequest(string Token, string Password);
public record ForgotPasswordRequest(string Email);
public record ResetPasswordRequest(string Token, string NewPassword);

public class AuthController : BaseApiController
{
    private readonly IMediator _mediator;
    private readonly IHostEnvironment _environment;

    public AuthController(IMediator mediator, IHostEnvironment environment)
    {
        _mediator = mediator;
        _environment = environment;
    }

    /// <summary>
    /// Authenticates with Google SSO credential (ID Token).
    /// Refresh token is saved in a secure HttpOnly cookie.
    /// </summary>
    [HttpPost("google")]
    [EnableRateLimiting(RateLimitingPolicies.Auth)]
    public async Task<IActionResult> GoogleLogin(
        [FromBody] GoogleLoginRequest request,
        CancellationToken cancellationToken)
    {
        var command = new GoogleLoginCommand(request.Credential, ClientIpAddress(), ClientUserAgent());
        var result = await _mediator.Send(command, cancellationToken);

        SetRefreshTokenCookie(result.RefreshToken, result.RefreshTokenExpiresAt);

        return Ok(new
        {
            accessToken = result.AccessToken,
            user = result.User
        });
    }

    /// <summary>
    /// Silently renews access token using the HttpOnly refresh token cookie.
    /// Implements token rotation to protect against token replay attacks.
    /// Returns 200 with isAuthenticated = false if session is missing or expired to prevent browser console 401 noise.
    /// </summary>
    [HttpPost("refresh")]
    [EnableRateLimiting(RateLimitingPolicies.AuthSession)]
    public async Task<IActionResult> RefreshToken(CancellationToken cancellationToken)
    {
        var refreshToken = Request.Cookies["refreshToken"];
        if (string.IsNullOrWhiteSpace(refreshToken))
        {
            return Ok(new { isAuthenticated = false });
        }

        try
        {
            var command = new RefreshSessionCommand(refreshToken, ClientIpAddress(), ClientUserAgent());
            var result = await _mediator.Send(command, cancellationToken);

            SetRefreshTokenCookie(result.RefreshToken, result.RefreshTokenExpiresAt);

            return Ok(new
            {
                isAuthenticated = true,
                accessToken = result.AccessToken,
                user = result.User
            });
        }
        catch (UnauthorizedAccessException)
        {
            // Deliberately do not delete the cookie here. In a multi-tab race this request
            // lost the rotation after another tab set a fresh cookie; deleting it would
            // destroy the winner's session. The stale cookie is harmless, overwritten on
            // the next login and expires on its own.
            return Ok(new { isAuthenticated = false });
        }
    }

    /// <summary>
    /// Logs out current session, revokes refresh token in database and clears the HttpOnly cookie.
    /// </summary>
    [HttpPost("logout")]
    [EnableRateLimiting(RateLimitingPolicies.AuthSession)]
    public async Task<IActionResult> Logout()
    {
        var refreshToken = Request.Cookies["refreshToken"];
        if (!string.IsNullOrWhiteSpace(refreshToken))
        {
            // Not tied to the request token: a client that disconnects mid-logout must still
            // end up with its refresh-token family revoked.
            await _mediator.Send(new LogoutCommand(refreshToken), CancellationToken.None);
        }

        DeleteRefreshTokenCookie();
        return Ok(new { message = "Đăng xuất thành công." });
    }

    /// <summary>
    /// Standard email/password login (if enabled).
    /// </summary>
    [HttpPost("login")]
    [EnableRateLimiting(RateLimitingPolicies.Auth)]
    public async Task<IActionResult> Login([FromBody] LoginCommand command, CancellationToken cancellationToken)
    {
        // Client-supplied body values are ignored: identity metadata comes from the connection.
        var commandWithMetadata = command with
        {
            IpAddress = ClientIpAddress(),
            UserAgent = ClientUserAgent()
        };

        var result = await _mediator.Send(commandWithMetadata, cancellationToken);
        SetRefreshTokenCookie(result.RefreshToken, result.ExpiresAt);
        return Ok(new
        {
            accessToken = result.AccessToken,
            expiresAt = result.ExpiresAt,
            user = result.User
        });
    }

    /// <summary>
    /// Public endpoint — students click the activation link from their email
    /// to set their password and activate their account.
    /// </summary>
    [HttpPost("setup-password")]
    [EnableRateLimiting(RateLimitingPolicies.AuthRecovery)]
    public async Task<IActionResult> SetupPassword(
        [FromBody] SetupPasswordRequest request,
        CancellationToken cancellationToken)
    {
        var result = await _mediator.Send(
            new SetupPasswordCommand(request.Token, request.Password),
            cancellationToken);

        if (!result.Success)
        {
            return BadRequest(new { success = false, message = result.Message });
        }

        return Ok(new { success = true, message = result.Message });
    }

    /// <summary>
    /// Initiates password reset for a forgotten password (BR-02: 15-minute token).
    /// Always returns 200 with generic success message to prevent user enumeration (BR-04).
    /// </summary>
    [HttpPost("forgot-password")]
    [EnableRateLimiting(RateLimitingPolicies.AuthRecovery)]
    public async Task<IActionResult> ForgotPassword(
        [FromBody] ForgotPasswordRequest request,
        CancellationToken cancellationToken)
    {
        var result = await _mediator.Send(
            new ForgotPasswordCommand(request.Email),
            cancellationToken);

        return Ok(new { success = true, message = result.Message });
    }

    /// <summary>
    /// Resets user password using the single-use token sent via email (BR-02).
    /// </summary>
    [HttpPost("reset-password")]
    [EnableRateLimiting(RateLimitingPolicies.AuthRecovery)]
    public async Task<IActionResult> ResetPassword(
        [FromBody] ResetPasswordRequest request,
        CancellationToken cancellationToken)
    {
        var result = await _mediator.Send(
            new ResetPasswordCommand(request.Token, request.NewPassword),
            cancellationToken);

        if (!result.Success)
        {
            return BadRequest(new { success = false, message = result.Message });
        }

        return Ok(new { success = true, message = result.Message });
    }

    // refresh_tokens.ip_address / user_agent are varchar(45) / varchar(500). Request headers are
    // client-controlled, so they are bounded here; an oversized User-Agent must not turn a
    // valid sign-in or refresh into a 500 (and a refresh 500 signs the user out client-side).
    internal const int MaxUserAgentLength = 500;
    private const int MaxIpAddressLength = 45;

    private string? ClientIpAddress() =>
        Truncate(HttpContext.Connection.RemoteIpAddress?.ToString(), MaxIpAddressLength);

    private string? ClientUserAgent() =>
        Truncate(Request.Headers.UserAgent.ToString(), MaxUserAgentLength);

    internal static string? Truncate(string? value, int maxLength) =>
        string.IsNullOrEmpty(value) ? null : value.Length <= maxLength ? value : value[..maxLength];

    private void SetRefreshTokenCookie(string refreshToken, DateTimeOffset expiresAt)
    {
        var cookieOptions = new CookieOptions
        {
            HttpOnly = true,
            Secure = IsSecureCookieRequired(),
            SameSite = SameSiteMode.Lax,
            Expires = expiresAt.UtcDateTime,
            Path = "/"
        };

        Response.Cookies.Append("refreshToken", refreshToken, cookieOptions);
    }

    private void DeleteRefreshTokenCookie()
    {
        Response.Cookies.Delete("refreshToken", new CookieOptions
        {
            HttpOnly = true,
            Secure = IsSecureCookieRequired(),
            SameSite = SameSiteMode.Lax,
            Path = "/"
        });
    }

    // Production (any non-Development environment) always marks the refresh cookie Secure —
    // even if a TLS-terminating proxy drops/misconfigures X-Forwarded-Proto. Local development
    // falls back to the request scheme so plain-HTTP LAN testing keeps working.
    private bool IsSecureCookieRequired() => !_environment.IsDevelopment() || Request.IsHttps;
}
