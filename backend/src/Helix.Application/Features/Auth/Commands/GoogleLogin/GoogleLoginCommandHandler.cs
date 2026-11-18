using Helix.Application.Common.Security;
using Helix.Application.Contracts.Identity;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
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

    public GoogleLoginCommandHandler(
        IApplicationDbContext context,
        IGoogleAuthService googleAuthService,
        ITokenService tokenService,
        IDateTimeService clock,
        ILogger<GoogleLoginCommandHandler> logger)
    {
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
        if (string.IsNullOrEmpty(user.GoogleId) || user.GoogleId != googleUser.GoogleId)
        {
            user.GoogleId = googleUser.GoogleId;
            isModified = true;
        }

        if (!string.IsNullOrEmpty(googleUser.AvatarUrl) && user.AvatarUrl != googleUser.AvatarUrl)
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

        var userDto = new AuthUserDto(
            user.Id,
            user.Email,
            user.FullName,
            roleString,
            user.Status.ToString(),
            user.AvatarUrl
        );

        return new AuthResult(accessToken, refreshTokenString, expiresAt, userDto);
    }
}
