using Helix.Application.Contracts.Identity;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.Auth.DTOs;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace Helix.Application.Features.Auth.Commands.Login;

public class LoginCommandHandler : IRequestHandler<LoginCommand, LoginResponse>
{
    public const int MaxFailedAccessAttempts = 5;
    public const int LockoutDurationMinutes = 30;

    private readonly IApplicationDbContext _context;
    private readonly IIdentityService _identityService;
    private readonly ITokenService _tokenService;
    private readonly ILogger<LoginCommandHandler> _logger;

    public LoginCommandHandler(
        IApplicationDbContext context,
        IIdentityService identityService,
        ITokenService tokenService,
        ILogger<LoginCommandHandler> logger)
    {
        _context = context;
        _identityService = identityService;
        _tokenService = tokenService;
        _logger = logger;
    }

    public async Task<LoginResponse> Handle(LoginCommand request, CancellationToken cancellationToken)
    {
        var user = await _context.Users
            .FirstOrDefaultAsync(u => u.Email == request.Email, cancellationToken);

        if (user == null || string.IsNullOrEmpty(user.PasswordHash))
        {
            throw new UnauthorizedAccessException("Invalid email or password.");
        }

        // BR-01: Check if the account is currently locked out
        if (user.LockoutEnd.HasValue)
        {
            if (user.LockoutEnd.Value > DateTimeOffset.UtcNow)
            {
                var remainingMinutes = Math.Max(1, (int)Math.Ceiling((user.LockoutEnd.Value - DateTimeOffset.UtcNow).TotalMinutes));
                throw new UnauthorizedAccessException(
                    $"Account is temporarily locked due to multiple failed login attempts. Please try again in {remainingMinutes} minute(s).");
            }

            // Lockout period has elapsed — clear lockout state and reset failed count
            user.LockoutEnd = null;
            user.FailedLoginAttempts = 0;
        }

        var isPasswordValid = _identityService.VerifyPassword(user.PasswordHash, request.Password);
        if (!isPasswordValid)
        {
            user.FailedLoginAttempts++;

            if (user.FailedLoginAttempts >= MaxFailedAccessAttempts)
            {
                user.LockoutEnd = DateTimeOffset.UtcNow.AddMinutes(LockoutDurationMinutes);
                await _context.SaveChangesAsync(cancellationToken);

                _logger.LogWarning(
                    "User account {UserId} ({Email}) has been locked out until {LockoutEnd} due to {Count} consecutive failed attempts.",
                    user.Id, user.Email, user.LockoutEnd, user.FailedLoginAttempts);

                throw new UnauthorizedAccessException(
                    $"Account has been locked for {LockoutDurationMinutes} minutes due to {MaxFailedAccessAttempts} consecutive failed login attempts.");
            }

            await _context.SaveChangesAsync(cancellationToken);
            throw new UnauthorizedAccessException("Invalid email or password.");
        }

        if (user.Status != UserStatus.Active)
        {
            if (user.FailedLoginAttempts > 0 || user.LockoutEnd != null)
            {
                user.FailedLoginAttempts = 0;
                user.LockoutEnd = null;
                await _context.SaveChangesAsync(cancellationToken);
            }

            throw new UnauthorizedAccessException("Your account is currently inactive.");
        }

        // Successful authentication: reset failed attempts and lockout
        if (user.FailedLoginAttempts > 0 || user.LockoutEnd != null)
        {
            user.FailedLoginAttempts = 0;
            user.LockoutEnd = null;
        }

        // Canonical PascalCase — must match Roles.* (policies), frontend ROLES and AuthUserDto. Do NOT lowercase.
        var roleString = user.Role.ToString();
        var accessToken = _tokenService.GenerateAccessToken(user.Id, user.Email, roleString);
        var refreshTokenString = _tokenService.GenerateRefreshToken();
        var expiresAt = DateTimeOffset.UtcNow.AddDays(7);

        var refreshToken = new RefreshToken
        {
            UserId = user.Id,
            Token = _tokenService.HashRefreshToken(refreshTokenString),
            ExpiresAt = expiresAt,
            IsRevoked = false
        };

        _context.RefreshTokens.Add(refreshToken);
        await _context.SaveChangesAsync(cancellationToken);

        var userDto = new AuthUserDto(
            user.Id,
            user.Email,
            user.FullName,
            roleString,
            user.Status.ToString(),
            user.AvatarUrl
        );

        return new LoginResponse(accessToken, refreshTokenString, expiresAt, userDto);
    }
}
