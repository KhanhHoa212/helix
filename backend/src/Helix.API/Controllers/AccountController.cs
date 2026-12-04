using Helix.Application.Features.Account;
using Helix.Application.Features.Account.Commands.ChangePassword;
using Helix.Application.Features.Account.Commands.RemoveAvatar;
using Helix.Application.Features.Account.Commands.SetPassword;
using Helix.Application.Features.Account.Commands.SignOutOtherDevices;
using Helix.Application.Features.Account.Commands.UpdateMyAccount;
using Helix.Application.Features.Account.Commands.UpdateMyPreferences;
using Helix.Application.Features.Account.Commands.UploadAvatar;
using Helix.Application.Features.Account.DTOs;
using Helix.Application.Features.Account.Queries.GetAvatarReadUrl;
using Helix.Application.Features.Account.Queries.GetMyAccount;
using Helix.Shared.Constants;
using MediatR;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace Helix.API.Controllers;

public record UpdateMyAccountRequest(string? FullName, string? Phone);
public record UpdateMyPreferencesRequest(string? UiTheme, string? NavLayout);
public record ChangePasswordRequest(string CurrentPassword, string NewPassword);
public record SetPasswordRequest(string NewPassword);

/// <summary>
/// Self-service account endpoints for every role. The account is always the caller's own,
/// read from the JWT; no endpoint here accepts a user id.
/// </summary>
[Authorize]
public class AccountController : BaseApiController
{
    // Multipart framing on top of the 2 MB picture limit.
    private const long AvatarRequestSizeLimitBytes = AccountAvatar.MaxBytes + 64 * 1024;

    private readonly IMediator _mediator;
    private readonly IHostEnvironment _environment;

    public AccountController(IMediator mediator, IHostEnvironment environment)
    {
        _mediator = mediator;
        _environment = environment;
    }

    [HttpGet("me")]
    public async Task<ActionResult<AccountProfileDto>> GetMe(CancellationToken cancellationToken) =>
        Ok(await _mediator.Send(new GetMyAccountQuery(), cancellationToken));

    [HttpPut("me")]
    public async Task<ActionResult<AccountProfileDto>> UpdateMe(
        [FromBody] UpdateMyAccountRequest request,
        CancellationToken cancellationToken) =>
        Ok(await _mediator.Send(new UpdateMyAccountCommand(request.FullName, request.Phone), cancellationToken));

    [HttpPut("preferences")]
    public async Task<ActionResult<AccountPreferencesDto>> UpdatePreferences(
        [FromBody] UpdateMyPreferencesRequest request,
        CancellationToken cancellationToken) =>
        Ok(await _mediator.Send(new UpdateMyPreferencesCommand(request.UiTheme, request.NavLayout), cancellationToken));

    [HttpPost("change-password")]
    [EnableRateLimiting(RateLimitingPolicies.AuthRecovery)]
    public async Task<IActionResult> ChangePassword(
        [FromBody] ChangePasswordRequest request,
        CancellationToken cancellationToken)
    {
        var renewal = await _mediator.Send(new ChangePasswordCommand(
            request.CurrentPassword,
            request.NewPassword,
            Request.Cookies[RefreshTokenCookie.Name],
            RefreshTokenCookie.ClientIpAddress(HttpContext),
            RefreshTokenCookie.ClientUserAgent(Request)), cancellationToken);
        return RenewedSession(renewal);
    }

    [HttpPost("set-password")]
    [EnableRateLimiting(RateLimitingPolicies.AuthRecovery)]
    public async Task<IActionResult> SetPassword(
        [FromBody] SetPasswordRequest request,
        CancellationToken cancellationToken)
    {
        var renewal = await _mediator.Send(new SetPasswordCommand(
            request.NewPassword,
            Request.Cookies[RefreshTokenCookie.Name],
            RefreshTokenCookie.ClientIpAddress(HttpContext),
            RefreshTokenCookie.ClientUserAgent(Request)), cancellationToken);
        return RenewedSession(renewal);
    }

    [HttpPost("sessions/sign-out-others")]
    [EnableRateLimiting(RateLimitingPolicies.AuthSession)]
    public async Task<IActionResult> SignOutOtherDevices(CancellationToken cancellationToken)
    {
        var renewal = await _mediator.Send(new SignOutOtherDevicesCommand(
            Request.Cookies[RefreshTokenCookie.Name],
            RefreshTokenCookie.ClientIpAddress(HttpContext),
            RefreshTokenCookie.ClientUserAgent(Request)), cancellationToken);
        return RenewedSession(renewal);
    }

    [HttpPost("avatar")]
    [RequestSizeLimit(AvatarRequestSizeLimitBytes)]
    [Consumes("multipart/form-data")]
    public async Task<ActionResult<AccountProfileDto>> UploadAvatar(IFormFile file, CancellationToken cancellationToken)
    {
        if (file is null || file.Length == 0)
        {
            return BadRequest(new
            {
                success = false,
                message = "File is required.",
                errors = (IDictionary<string, string[]>?)null
            });
        }

        await using var stream = file.OpenReadStream();
        return Ok(await _mediator.Send(new UploadAvatarCommand(stream, file.Length), cancellationToken));
    }

    [HttpDelete("avatar")]
    public async Task<ActionResult<AccountProfileDto>> RemoveAvatar(CancellationToken cancellationToken) =>
        Ok(await _mediator.Send(new RemoveAvatarCommand(), cancellationToken));

    /// <summary>
    /// Image tags cannot send the bearer token, so this read is anonymous: the 128-bit random file
    /// name is the capability. Redirects to a 10-minute presigned R2 URL.
    /// </summary>
    [HttpGet("avatars/{fileName}")]
    [AllowAnonymous]
    public async Task<IActionResult> GetAvatar(string fileName, CancellationToken cancellationToken)
    {
        var url = await _mediator.Send(new GetAvatarReadUrlQuery(fileName), cancellationToken);
        if (url is null)
        {
            return NotFound();
        }

        // Shorter than the presigned URL lifetime, so a cached redirect never points at an expired URL.
        Response.Headers.CacheControl = "private, max-age=300";
        return Redirect(url);
    }

    private IActionResult RenewedSession(AccountSessionRenewal renewal)
    {
        RefreshTokenCookie.Append(Response, renewal.RefreshToken, renewal.RefreshTokenExpiresAt,
            secure: !_environment.IsDevelopment() || Request.IsHttps);
        return Ok(new { accessToken = renewal.AccessToken, otherSessionsEnded = renewal.OtherSessionsEnded });
    }
}
