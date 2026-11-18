using Helix.Application.Common.Security;
using Helix.Application.Contracts.Identity;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Auth.DTOs;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Auth.Commands.GoogleLogin;

public class GoogleLoginCommandHandler : IRequestHandler<GoogleLoginCommand, AuthResult>
{
    private readonly IApplicationDbContext _context;
    private readonly IGoogleAuthService _googleAuthService;
    private readonly ITokenService _tokenService;
    private readonly IDateTimeService _clock;

    public GoogleLoginCommandHandler(
        IApplicationDbContext context,
        IGoogleAuthService googleAuthService,
        ITokenService tokenService,
        IDateTimeService clock)
    {
        _context = context;
        _googleAuthService = googleAuthService;
        _tokenService = tokenService;
        _clock = clock;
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
            throw new UnauthorizedAccessException("Tài khoản Google này chưa được cấp quyền truy cập hệ thống HELIX. Vui lòng liên hệ Quản trị viên.");
        }

        if (user.Status != UserStatus.Active)
        {
            throw new UnauthorizedAccessException("This account is unavailable. Please contact an administrator.");
        }

        var now = new DateTimeOffset(DateTime.SpecifyKind(_clock.UtcNow, DateTimeKind.Utc));

        if (user.LockoutEnd.HasValue && user.LockoutEnd.Value > now)
        {
            var remainingMinutes = Math.Max(1, (int)Math.Ceiling((user.LockoutEnd.Value - now).TotalMinutes));
            throw new UnauthorizedAccessException(
                $"Account is temporarily locked due to multiple failed login attempts. Please try again in {remainingMinutes} minute(s).");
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
