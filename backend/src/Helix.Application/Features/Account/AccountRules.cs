using Helix.Application.Common.Security;
using Helix.Application.Contracts.Identity;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.Account.DTOs;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Account;

public static class AccountRules
{
    /// <summary>
    /// Students cannot rename themselves: their name comes from the Hope School import and is what
    /// attendance sheets, gradebooks and the school's Excel exports show. Staff accounts can.
    /// </summary>
    public static bool CanEditFullName(UserRole role) => role != UserRole.Student;

    public const int MaxFullNameLength = 150;
    public const int MaxPhoneLength = 20;

    /// <summary>Wrong current passwords count towards the sign-in lockout (BR-01: 5 attempts, 30 minutes).</summary>
    public const int MaxFailedPasswordAttempts = 5;
    public const int LockoutMinutes = 30;
}

/// <summary>
/// Ends every session of a user and opens a new one for the device making the request.
/// Used after a password change/set and for "sign out of other devices". Must run inside the
/// caller's transaction so the account change and the end of the other sessions commit together.
/// </summary>
internal static class AccountSessionRenewer
{
    // refresh_tokens.revoked_reason only accepts logout/rotated/compromised/expired.
    private const string RevokedReason = "compromised";

    public static async Task<AccountSessionRenewal> EndAllAndRenewAsync(
        IApplicationDbContext context,
        ITokenService tokenService,
        User user,
        string? currentRefreshToken,
        string? ipAddress,
        string? userAgent,
        DateTimeOffset now,
        CancellationToken cancellationToken)
    {
        // The new session keeps this device's original end, so signing out elsewhere never
        // extends a session beyond AuthSessionPolicy.MaxSessionLifetime.
        DateTimeOffset? currentSessionEnd = null;
        if (!string.IsNullOrWhiteSpace(currentRefreshToken))
        {
            var currentHash = tokenService.HashRefreshToken(currentRefreshToken);
            currentSessionEnd = await context.RefreshTokens
                .AsNoTracking()
                .Where(t => t.Token == currentHash && t.UserId == user.Id && !t.IsRevoked && t.ExpiresAt > now)
                .Select(t => (DateTimeOffset?)t.SessionExpiresAt)
                .FirstOrDefaultAsync(cancellationToken);
        }

        var sessionEnd = currentSessionEnd is { } end && end > now ? end : AuthSessionPolicy.SessionEnd(now);

        var revoked = await context.RevokeUserRefreshTokensAsync(user.Id, RevokedReason, now, cancellationToken);

        // The revocation bumped security_version in SQL; tokens must carry the new value.
        var securityVersion = await context.Users
            .AsNoTracking()
            .Where(u => u.Id == user.Id)
            .Select(u => u.SecurityVersion)
            .SingleAsync(cancellationToken);

        var refreshTokenString = tokenService.GenerateRefreshToken();
        var expiresAt = AuthSessionPolicy.TokenExpiry(now, sessionEnd);
        context.RefreshTokens.Add(new RefreshToken
        {
            UserId = user.Id,
            Token = tokenService.HashRefreshToken(refreshTokenString),
            ExpiresAt = expiresAt,
            SessionExpiresAt = sessionEnd,
            IsRevoked = false,
            IpAddress = ipAddress,
            UserAgent = userAgent,
            CreatedAt = now
        });
        await context.SaveChangesAsync(cancellationToken);

        var accessToken = tokenService.GenerateAccessToken(user.Id, user.Email, user.Role.ToString(), securityVersion);
        var otherSessionsEnded = Math.Max(0, revoked - (currentSessionEnd is null ? 0 : 1));
        return new AccountSessionRenewal(accessToken, refreshTokenString, expiresAt, otherSessionsEnded);
    }
}
