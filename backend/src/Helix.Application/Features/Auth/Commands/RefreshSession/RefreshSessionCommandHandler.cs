using Helix.Application.Common.Security;
using Helix.Application.Contracts.Identity;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Auth.DTOs;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Auth.Commands.RefreshSession;

public class RefreshSessionCommandHandler : IRequestHandler<RefreshSessionCommand, AuthResult>
{
    // Two tabs sharing one HttpOnly cookie refresh at the same time: the loser reaches this
    // handler after the winner committed the rotation. Treating that immediate replay as a
    // theft would revoke the winner's fresh token and log every tab out. A replay outside
    // this short window is still handled as a compromise.
    private static readonly TimeSpan RotationReplayGracePeriod = TimeSpan.FromSeconds(30);

    private readonly IApplicationDbContext _context;
    private readonly ITokenService _tokenService;
    private readonly IDateTimeService _clock;

    public RefreshSessionCommandHandler(
        IApplicationDbContext context,
        ITokenService tokenService,
        IDateTimeService clock)
    {
        _context = context;
        _tokenService = tokenService;
        _clock = clock;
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

        // Detect reuse attack (RFC 6819 §5.2.2.3: if an already revoked token is used,
        // it indicates a replay/compromise attack. Revoke entire token family for this user.)
        if (storedToken.IsRevoked)
        {
            var isBenignRotationRace =
                storedToken.RevokedReason == "rotated"
                && storedToken.RevokedAt.HasValue
                && now - storedToken.RevokedAt.Value <= RotationReplayGracePeriod
                && !string.IsNullOrEmpty(storedToken.ReplacedByToken);

            // Only a replayed *rotated* token proves reuse of a token that was replaced by
            // a live session. Tokens revoked by logout, password reset/deactivation, or
            // expiry are terminal: replaying one (a stale tab, a delayed request, or an
            // attacker holding an already-dead token) must not log out the user's other
            // devices or their newer session.
            if (storedToken.RevokedReason == "rotated" && !isBenignRotationRace)
            {
                var activeTokens = await _context.RefreshTokens
                    .Where(rt => rt.UserId == storedToken.UserId && !rt.IsRevoked)
                    .ToListAsync(cancellationToken);

                if (activeTokens.Count > 0)
                {
                    foreach (var token in activeTokens)
                    {
                        token.IsRevoked = true;
                        token.RevokedAt = now;
                        // Phải nằm trong ck_refresh_tokens_revoked_reason
                        // ('logout','rotated','compromised','expired') và MaxLength(20).
                        token.RevokedReason = "compromised";
                    }

                    try
                    {
                        await _context.SaveChangesAsync(cancellationToken);
                    }
                    catch (DbUpdateConcurrencyException)
                    {
                        // A concurrent request already revoked part of the family (e.g. the
                        // legitimate client rotated while this replay was in flight). The reuse
                        // is still refused below; the winner's request owns the final state.
                    }
                }
            }

            throw new UnauthorizedAccessException("Phiên đăng nhập đã bị thu hồi hoặc đã hết hiệu lực.");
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
        if (user.Status != UserStatus.Active)
        {
            throw new UnauthorizedAccessException("Tài khoản của bạn đang ở trạng thái không hoạt động hoặc đang chờ duyệt.");
        }

        // Token rotation: revoke old token and issue a new one
        var newRefreshTokenString = _tokenService.GenerateRefreshToken();
        var hashedNewRefreshToken = _tokenService.HashRefreshToken(newRefreshTokenString);
        var newExpiresAt = AuthSessionPolicy.TokenExpiry(now, storedToken.SessionExpiresAt);

        storedToken.IsRevoked = true;
        storedToken.RevokedAt = now;
        storedToken.RevokedReason = "rotated";
        storedToken.ReplacedByToken = hashedNewRefreshToken;

        var newRefreshToken = new RefreshToken
        {
            UserId = user.Id,
            Token = hashedNewRefreshToken,
            ExpiresAt = newExpiresAt,
            SessionExpiresAt = storedToken.SessionExpiresAt,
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
            throw new UnauthorizedAccessException("Phiên đăng nhập đã bị thu hồi hoặc đã hết hiệu lực.");
        }

        var roleString = user.Role.ToString();
        var accessToken = _tokenService.GenerateAccessToken(user.Id, user.Email, roleString, user.SecurityVersion);

        var userDto = new AuthUserDto(
            user.Id,
            user.Email,
            user.FullName,
            roleString,
            user.Status.ToString(),
            user.AvatarUrl
        );

        return new AuthResult(accessToken, newRefreshTokenString, newExpiresAt, userDto);
    }
}
