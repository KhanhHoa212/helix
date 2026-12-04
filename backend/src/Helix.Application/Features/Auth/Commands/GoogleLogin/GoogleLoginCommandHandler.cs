using Helix.Application.Features.Account;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Identity;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Auth.Common;
using Helix.Application.Features.Auth.DTOs;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace Helix.Application.Features.Auth.Commands.GoogleLogin;

public class GoogleLoginCommandHandler : IRequestHandler<GoogleLoginCommand, AuthResult>
{
    /// <summary>
    /// BR-04/BR-05: one public answer for every Google account that cannot sign in (not
    /// provisioned, not Active, locked), so the response does not tell which state applies.
    /// The specific reason is logged for support.
    /// </summary>
    public const string SignInUnavailableMessage =
        "This Google account cannot sign in to HELIX. Please contact an administrator.";

    private readonly IApplicationDbContext _context;
    private readonly IGoogleAuthService _googleAuthService;
    private readonly ITokenService _tokenService;
    private readonly IDateTimeService _clock;
    private readonly ILogger<GoogleLoginCommandHandler> _logger;
    private readonly ICurrentUserService _currentUser;

    public GoogleLoginCommandHandler(
        IApplicationDbContext context,
        IGoogleAuthService googleAuthService,
        ITokenService tokenService,
        IDateTimeService clock,
        ILogger<GoogleLoginCommandHandler> logger,
        ICurrentUserService currentUser)
    {
        _currentUser = currentUser;
        _context = context;
        _googleAuthService = googleAuthService;
        _tokenService = tokenService;
        _clock = clock;
        _logger = logger;
    }

    public async Task<AuthResult> Handle(GoogleLoginCommand request, CancellationToken cancellationToken)
    {
        var googleUser = await _googleAuthService.ValidateIdTokenAsync(request.Credential, cancellationToken);
        if (googleUser == null)
        {
            throw new UnauthorizedAccessException("Xác thực tài khoản Google không thành công. Token không hợp lệ.");
        }

        var user = await _context.Users
            .FirstOrDefaultAsync(u => u.Email.ToLower() == googleUser.Email.ToLower(), cancellationToken);

        if (user == null)
        {
            // Never log the email of an unprovisioned identity as if it were an account.
            _logger.LogWarning("Google sign-in rejected: the Google identity is not provisioned.");
            throw new UnauthorizedAccessException(SignInUnavailableMessage);
        }

        if (user.Status != UserStatus.Active)
        {
            _logger.LogWarning(
                "Google sign-in rejected for user {UserId}: account status is {Status}.", user.Id, user.Status);
            throw new UnauthorizedAccessException(SignInUnavailableMessage);
        }

        var now = new DateTimeOffset(DateTime.SpecifyKind(_clock.UtcNow, DateTimeKind.Utc));

        if (user.LockoutEnd.HasValue && user.LockoutEnd.Value > now)
        {
            _logger.LogWarning(
                "Google sign-in rejected for user {UserId}: account locked until {LockoutEnd}.", user.Id, user.LockoutEnd);
            throw new UnauthorizedAccessException(SignInUnavailableMessage);
        }

        // Sync profile details from Google if empty or changed
        var isModified = false;
        if (user.FailedLoginAttempts > 0 || user.LockoutEnd != null)
        {
            user.FailedLoginAttempts = 0;
            user.LockoutEnd = null;
            isModified = true;
        }
        // BR-05: the Google subject is immutable for a Google account, while the email of a
        // Workspace address can be re-assigned to another person. Bind on first sign-in, then
        // require the same subject; a different one is never silently re-linked (account
        // takeover).
        if (string.IsNullOrEmpty(user.GoogleId))
        {
            // AUTH-01: bind in one conditional UPDATE. Two concurrent first sign-ins (same email, different
            // subjects) cannot both bind and both get a session; the later one is rejected. A subject already
            // bound to another account (its Google email changed since) is rejected instead of hitting the
            // unique index as a 500.
            var bind = await _context.TryBindGoogleIdentityAsync(user.Id, googleUser.GoogleId, now, cancellationToken);
            if (bind != GoogleIdentityBindResult.Bound)
            {
                _logger.LogWarning(
                    "Google sign-in rejected for user {UserId}: {Reason}.",
                    user.Id,
                    bind == GoogleIdentityBindResult.IdentityBoundToAnotherAccount
                        ? "the Google identity is linked to another account"
                        : "another Google identity was linked to the account concurrently");
                throw new UnauthorizedAccessException(SignInUnavailableMessage);
            }

            // Keep the tracked copy in step. The database already holds exactly this value (confirmed by
            // the bind), so the later save at most rewrites the same subject.
            user.GoogleId = googleUser.GoogleId;
        }
        else if (!string.Equals(user.GoogleId, googleUser.GoogleId, StringComparison.Ordinal))
        {
            _logger.LogWarning(
                "Google sign-in rejected for user {UserId}: the Google identity differs from the one linked to the account.",
                user.Id);
            throw new UnauthorizedAccessException(SignInUnavailableMessage);
        }

        // A picture the user uploaded on the profile page wins over the Google account picture.
        if (!string.IsNullOrEmpty(googleUser.AvatarUrl)
            && !AccountAvatar.IsUploaded(user.AvatarUrl)
            && user.AvatarUrl != googleUser.AvatarUrl)
        {
            user.AvatarUrl = googleUser.AvatarUrl;
            isModified = true;
        }

        if ((string.IsNullOrWhiteSpace(user.FullName) || user.FullName == user.Email) && !string.IsNullOrWhiteSpace(googleUser.FullName))
        {
            user.FullName = googleUser.FullName;
            isModified = true;
        }

        var roleString = user.Role.ToString();
        var accessToken = _tokenService.GenerateAccessToken(user.Id, user.Email, roleString, user.SecurityVersion);
        var refreshTokenString = _tokenService.GenerateRefreshToken();
        var sessionExpiresAt = AuthSessionPolicy.SessionEnd(now);
        var expiresAt = AuthSessionPolicy.TokenExpiry(now, sessionExpiresAt);

        var refreshToken = new RefreshToken
        {
            UserId = user.Id,
            Token = _tokenService.HashRefreshToken(refreshTokenString),
            ExpiresAt = expiresAt,
            SessionExpiresAt = sessionExpiresAt,
            IsRevoked = false,
            IpAddress = request.IpAddress,
            UserAgent = request.UserAgent,
            CreatedAt = now
        };

        _context.RefreshTokens.Add(refreshToken);

        if (isModified)
        {
            user.UpdatedAt = now;
        }

        await _context.SaveChangesAsync(cancellationToken);

        // Separate best-effort save: the session already exists, so a failed audit write must
        // never turn a successful sign-in into an error.
        try
        {
            _context.AuditLogs.Add(AuthAuditLog.ForAnonymous(
                AuthAuditLog.LoginSucceeded, user.Id, "Signed in with Google", _currentUser));
            await _context.SaveChangesAsync(cancellationToken);
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Could not write the sign-in audit record for user {UserId}.", user.Id);
        }

        var userDto = new AuthUserDto(
            user.Id,
            user.Email,
            user.FullName,
            roleString,
            user.Status.ToString(),
            user.AvatarUrl,
            await AuthUserDolphin.HasDolphinAsync(_context, user, cancellationToken),
            user.UiTheme,
            user.NavLayout
        );

        return new AuthResult(accessToken, refreshTokenString, expiresAt, userDto);
    }
}
