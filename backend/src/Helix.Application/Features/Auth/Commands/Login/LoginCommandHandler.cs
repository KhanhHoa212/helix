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

namespace Helix.Application.Features.Auth.Commands.Login;

public class LoginCommandHandler : IRequestHandler<LoginCommand, LoginResponse>
{
    public const int MaxFailedAccessAttempts = 5;
    public const int LockoutDurationMinutes = 30;

    private readonly IApplicationDbContext _context;
    private readonly IIdentityService _identityService;
    private readonly ITokenService _tokenService;
    private readonly IDateTimeService _clock;
    private readonly ICurrentUserService _currentUser;
    private readonly ILogger<LoginCommandHandler> _logger;

    public LoginCommandHandler(
        IApplicationDbContext context,
        IIdentityService identityService,
        ITokenService tokenService,
        IDateTimeService clock,
        ICurrentUserService currentUser,
        ILogger<LoginCommandHandler> logger)
    {
        _context = context;
        _identityService = identityService;
        _tokenService = tokenService;
        _clock = clock;
        _currentUser = currentUser;
        _logger = logger;
    }

    public async Task<LoginResponse> Handle(LoginCommand request, CancellationToken cancellationToken)
    {
        var now = new DateTimeOffset(DateTime.SpecifyKind(_clock.UtcNow, DateTimeKind.Utc));

        // Emails are stored lowercased (create/import normalize them), so compare on the
        // lower(email) expression index instead of requiring the client to type exact case.
        var normalizedEmail = request.Email.Trim().ToLowerInvariant();
        var user = await _context.Users
            .FirstOrDefaultAsync(u => u.Email.ToLower() == normalizedEmail, cancellationToken);

        if (user == null || string.IsNullOrEmpty(user.PasswordHash))
        {
            // BR-04: spend the same BCrypt work as a real check, otherwise the response time
            // tells an attacker which emails have an account.
            _identityService.SimulatePasswordVerification(request.Password);

            // Only an existing account is audited; an unknown email writes nothing so the
            // request text is never stored.
            if (user != null)
            {
                await TryRecordAsync(
                    [AuthAuditLog.ForAnonymous(
                        AuthAuditLog.LoginFailed, user.Id, "Account has no password set", _currentUser)],
                    cancellationToken);
            }

            throw new UnauthorizedAccessException("Invalid email or password.");
        }

        // BR-01: Check if the account is currently locked out.
        // BR-04: never reveal account existence — the lockout branch is reachable with a wrong
        // password, so it must answer with the same generic message as any failed login.
        if (user.LockoutEnd.HasValue)
        {
            if (user.LockoutEnd.Value > now)
            {
                _logger.LogWarning(
                    "Login rejected for {Email}: account is locked until {LockoutEnd}.",
                    normalizedEmail, user.LockoutEnd);

                // Same timing as any failed login; the real hash is never checked while locked.
                _identityService.SimulatePasswordVerification(request.Password);
                await TryRecordAsync(
                    [AuthAuditLog.ForAnonymous(
                        AuthAuditLog.LoginFailed, user.Id,
                        $"Account locked until {FormatUtc(user.LockoutEnd.Value)}", _currentUser)],
                    cancellationToken);
                throw new UnauthorizedAccessException("Invalid email or password.");
            }

            // Lockout period has elapsed. The tracked user is intentionally left untouched here:
            // RegisterFailedLoginAttemptAsync resets an expired lockout itself, the success and
            // inactive paths below clear it, and the audit SaveChanges on a failed sign-in must
            // not overwrite the atomic counter with a stale in-memory value.
        }

        var isPasswordValid = _identityService.VerifyPassword(user.PasswordHash, request.Password);
        if (!isPasswordValid)
        {
            // Atomic counter + threshold: parallel wrong-password requests cannot each
            // overwrite the same pre-increment value and bypass the lockout (BR-01).
            var attempt = await _context.RegisterFailedLoginAttemptAsync(
                user.Id,
                MaxFailedAccessAttempts,
                now.AddMinutes(LockoutDurationMinutes),
                now,
                cancellationToken);

            if (attempt is { LockoutEnd: { } lockoutEnd } && lockoutEnd > now)
            {
                _logger.LogWarning(
                    "User account {UserId} ({Email}) has been locked out until {LockoutEnd} due to {Count} consecutive failed attempts.",
                    user.Id, user.Email, lockoutEnd, attempt.FailedLoginAttempts);
            }

            var auditRows = new List<AuditLog>
            {
                AuthAuditLog.ForAnonymous(
                    AuthAuditLog.LoginFailed, user.Id,
                    attempt is null
                        ? "Wrong password"
                        : $"Wrong password (attempt {attempt.FailedLoginAttempts}/{MaxFailedAccessAttempts})",
                    _currentUser)
            };

            // The attempt that crosses the threshold is the one that newly locks the account.
            if (attempt is { LockoutEnd: { } newLockoutEnd }
                && newLockoutEnd > now
                && attempt.FailedLoginAttempts == MaxFailedAccessAttempts)
            {
                auditRows.Add(AuthAuditLog.ForAnonymous(
                    AuthAuditLog.AccountLocked, user.Id,
                    $"Locked until {FormatUtc(newLockoutEnd)} after {MaxFailedAccessAttempts} failed sign-ins",
                    _currentUser));
            }

            await TryRecordAsync(auditRows, cancellationToken);

            // BR-04: generic message — announcing a fresh lockout would confirm the account exists.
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

            await TryRecordAsync(
                [AuthAuditLog.ForAnonymous(
                    AuthAuditLog.LoginFailed, user.Id, $"Account not active ({user.Status})", _currentUser)],
                cancellationToken);

            // BR-04: same public answer as a wrong password; the real reason stays in the log.
            _logger.LogWarning(
                "Login rejected for user {UserId}: account status is {Status}.", user.Id, user.Status);
            throw new UnauthorizedAccessException("Invalid email or password.");
        }

        // Successful authentication: reset failed attempts and lockout
        if (user.FailedLoginAttempts > 0 || user.LockoutEnd != null)
        {
            user.FailedLoginAttempts = 0;
            user.LockoutEnd = null;
        }

        // Canonical PascalCase — must match Roles.* (policies), frontend ROLES and AuthUserDto. Do NOT lowercase.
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

    private static string FormatUtc(DateTimeOffset value) =>
        value.UtcDateTime.ToString("yyyy-MM-dd HH:mm:ss 'UTC'", System.Globalization.CultureInfo.InvariantCulture);

    /// <summary>
    /// Best-effort audit write for a rejected sign-in: a failure is logged and swallowed so the
    /// caller still answers with the same generic error (BR-04), never a different exception.
    /// </summary>
    private async Task TryRecordAsync(IReadOnlyCollection<AuditLog> rows, CancellationToken cancellationToken)
    {
        try
        {
            foreach (var row in rows)
            {
                _context.AuditLogs.Add(row);
            }

            await _context.SaveChangesAsync(cancellationToken);
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Could not write the sign-in audit record ({Action}).", rows.First().Action);
        }
    }
}
