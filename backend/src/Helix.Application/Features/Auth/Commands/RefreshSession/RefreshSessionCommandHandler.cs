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

namespace Helix.Application.Features.Auth.Commands.RefreshSession;

public class RefreshSessionCommandHandler : IRequestHandler<RefreshSessionCommand, AuthResult>
{
    private readonly IApplicationDbContext _context;
    private readonly ITokenService _tokenService;
    private readonly IDateTimeService _clock;
    private readonly ICurrentUserService _currentUser;
    private readonly ILogger<RefreshSessionCommandHandler> _logger;
    private readonly INotificationRealtimeService? _realtime;

    public RefreshSessionCommandHandler(
        IApplicationDbContext context,
        ITokenService tokenService,
        IDateTimeService clock,
        ICurrentUserService currentUser,
        ILogger<RefreshSessionCommandHandler> logger,
        INotificationRealtimeService? realtime = null)
    {
        _context = context;
        _tokenService = tokenService;
        _clock = clock;
        _currentUser = currentUser;
        _logger = logger;
        _realtime = realtime;
    }

    public async Task<AuthResult> Handle(RefreshSessionCommand request, CancellationToken cancellationToken)
    {
        if (string.IsNullOrWhiteSpace(request.Token))
        {
            throw new UnauthorizedAccessException("Refresh token không được để trống.");
        }

        var now = new DateTimeOffset(DateTime.SpecifyKind(_clock.UtcNow, DateTimeKind.Utc));

        var storedToken = await _context.RefreshTokens
            .Include(rt => rt.User)
            .FirstOrDefaultAsync(rt => rt.Token == _tokenService.HashRefreshToken(request.Token), cancellationToken);

        if (storedToken == null)
        {
            throw new UnauthorizedAccessException("Phiên đăng nhập không tồn tại hoặc không hợp lệ.");
        }

        if (storedToken.IsRevoked)
        {
            // Only a replayed *rotated* token can prove reuse of a token that was replaced by
            // a live session. Tokens revoked by logout, password reset/deactivation, or
            // expiry are terminal: replaying one (a stale tab, a delayed request, or an
            // attacker holding an already-dead token) must not log out the user's other
            // devices or their newer session.
            if (storedToken.RevokedReason == "rotated"
                && storedToken.RevokedAt.HasValue
                && !string.IsNullOrEmpty(storedToken.ReplacedByToken))
            {
                var sinceRotation = now - storedToken.RevokedAt.Value;

                // Two tabs sharing one cookie: the loser replays right after the winner
                // committed. The cookie jar already holds the winner's token; revoke nothing.
                if (sinceRotation <= AuthSessionPolicy.RotationReplayGracePeriod)
                {
                    throw new UnauthorizedAccessException(RevokedMessage);
                }

                // "Lost response": the rotation committed but the client never received the
                // new cookie (network drop). If the successor was never used and the same
                // client (user agent) comes back shortly after, rotate the successor again.
                if (sinceRotation <= AuthSessionPolicy.LostResponseRecoveryWindow)
                {
                    var successor = await _context.RefreshTokens
                        .FirstOrDefaultAsync(
                            rt => rt.Token == storedToken.ReplacedByToken && rt.UserId == storedToken.UserId,
                            cancellationToken);

                    if (successor is not null
                        && !successor.IsRevoked
                        && successor.ExpiresAt > now
                        && successor.SessionExpiresAt > now
                        && string.Equals(successor.UserAgent, request.UserAgent, StringComparison.Ordinal))
                    {
                        EnsureActive(storedToken.User);
                        return await RotateAsync(successor, storedToken.User, request, now, cancellationToken);
                    }
                }

                await HandleReuseAsync(storedToken, now, cancellationToken);
            }

            throw new UnauthorizedAccessException(RevokedMessage);
        }

        // A session cannot be extended forever: past its hard end (AuthSessionPolicy) the user
        // signs in again, even if every token was rotated on time.
        if (storedToken.ExpiresAt <= now || storedToken.SessionExpiresAt <= now)
        {
            storedToken.IsRevoked = true;
            storedToken.RevokedAt = now;
            storedToken.RevokedReason = "expired";
            try
            {
                await _context.SaveChangesAsync(cancellationToken);
            }
            catch (DbUpdateConcurrencyException)
            {
                // Another request already consumed this token concurrently — same outcome.
            }

            throw new UnauthorizedAccessException("Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.");
        }

        var user = storedToken.User;
        EnsureActive(user);

        return await RotateAsync(storedToken, user, request, now, cancellationToken);
    }

    private const string RevokedMessage = "Phiên đăng nhập đã bị thu hồi hoặc đã hết hiệu lực.";

    private static void EnsureActive(User user)
    {
        if (user.Status != UserStatus.Active)
        {
            throw new UnauthorizedAccessException("Tài khoản của bạn đang ở trạng thái không hoạt động hoặc đang chờ duyệt.");
        }
    }

    /// <summary>
    /// A rotated token was replayed outside both benign windows (or its successor was already
    /// used): treat it as theft. Revokes every session of the user in one statement (which also
    /// bumps security_version so stolen access tokens stop working), audits it and tells the
    /// user's devices.
    /// </summary>
    private async Task HandleReuseAsync(RefreshToken storedToken, DateTimeOffset now, CancellationToken cancellationToken)
    {
        // Phải nằm trong ck_refresh_tokens_revoked_reason
        // ('logout','rotated','compromised','expired') và MaxLength(20).
        await _context.RevokeUserRefreshTokensAsync(storedToken.UserId, "compromised", now, cancellationToken);

        try
        {
            _context.AuditLogs.Add(AuthAuditLog.ForAnonymous(
                AuthAuditLog.RefreshTokenReuseDetected,
                storedToken.UserId,
                "Rotated refresh token replayed; all sessions revoked",
                _currentUser));
            await _context.SaveChangesAsync(cancellationToken);
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Could not write the refresh-token reuse audit record for user {UserId}.", storedToken.UserId);
        }

        _logger.LogWarning("Refresh token reuse detected for user {UserId}; every session was revoked.", storedToken.UserId);

        await SessionRevocationNotifier.TryNotifyAsync(_realtime, storedToken.UserId, _logger);
    }

    /// <summary>Revokes <paramref name="current"/> as rotated and issues its successor plus a new access token.</summary>
    private async Task<AuthResult> RotateAsync(
        RefreshToken current, User user, RefreshSessionCommand request, DateTimeOffset now, CancellationToken cancellationToken)
    {
        var newRefreshTokenString = _tokenService.GenerateRefreshToken();
        var hashedNewRefreshToken = _tokenService.HashRefreshToken(newRefreshTokenString);
        var newExpiresAt = AuthSessionPolicy.TokenExpiry(now, current.SessionExpiresAt);

        current.IsRevoked = true;
        current.RevokedAt = now;
        current.RevokedReason = "rotated";
        current.ReplacedByToken = hashedNewRefreshToken;

        var newRefreshToken = new RefreshToken
        {
            UserId = user.Id,
            Token = hashedNewRefreshToken,
            ExpiresAt = newExpiresAt,
            SessionExpiresAt = current.SessionExpiresAt,
            IsRevoked = false,
            IpAddress = request.IpAddress,
            UserAgent = request.UserAgent,
            CreatedAt = now
        };

        _context.RefreshTokens.Add(newRefreshToken);
        try
        {
            await _context.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateConcurrencyException)
        {
            // Two requests raced with the same refresh token and the other one rotated first.
            // The loser must not mint a second live session; the client retries with the
            // winner's cookie (or re-authenticates). A later replay of the stale token is
            // still caught by the reuse detection above.
            throw new UnauthorizedAccessException(RevokedMessage);
        }

        var roleString = user.Role.ToString();
        var accessToken = _tokenService.GenerateAccessToken(user.Id, user.Email, roleString, user.SecurityVersion);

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

        return new AuthResult(accessToken, newRefreshTokenString, newExpiresAt, userDto);
    }
}
