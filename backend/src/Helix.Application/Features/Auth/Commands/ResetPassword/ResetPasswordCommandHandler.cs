using Helix.Application.Contracts.Identity;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using MediatR;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace Helix.Application.Features.Auth.Commands.ResetPassword;

public class ResetPasswordCommandHandler : IRequestHandler<ResetPasswordCommand, ResetPasswordResult>
{
    private readonly IApplicationDbContext _context;
    private readonly IIdentityService _identityService;
    private readonly IDateTimeService _clock;
    private readonly ILogger<ResetPasswordCommandHandler> _logger;

    public ResetPasswordCommandHandler(
        IApplicationDbContext context,
        IIdentityService identityService,
        IDateTimeService clock,
        ILogger<ResetPasswordCommandHandler> logger)
    {
        _context = context;
        _identityService = identityService;
        _clock = clock;
        _logger = logger;
    }

    public async Task<ResetPasswordResult> Handle(
        ResetPasswordCommand request,
        CancellationToken cancellationToken)
    {
        var now = new DateTimeOffset(DateTime.SpecifyKind(_clock.UtcNow, DateTimeKind.Utc));

        var user = await _context.Users
            .FirstOrDefaultAsync(u => u.PasswordResetToken == request.Token, cancellationToken);

        if (user is null)
        {
            // Vague error — do not reveal token existence (BR-04).
            return new ResetPasswordResult(
                false,
                "Invalid or expired password reset link. Please request a new link.");
        }

        // ── Expiry check (BR-02: 15-minute validity) ────────────────────────
        if (!user.PasswordResetTokenExpiresAt.HasValue ||
            user.PasswordResetTokenExpiresAt.Value < now)
        {
            // Invalidate the expired token to prevent further attempts
            user.PasswordResetToken = null;
            user.PasswordResetTokenExpiresAt = null;
            await _context.SaveChangesAsync(cancellationToken);

            return new ResetPasswordResult(
                false,
                "This password reset link has expired (valid for 15 minutes). Please request a new link.");
        }

        // ── Atomic single-use consume (BR-02) ───────────────────────────────
        // The conditional UPDATE inside ConsumePasswordResetTokenAsync is the gate:
        // two concurrent submissions with the same link can only succeed once.
        var consumed = await _context.ConsumePasswordResetTokenAsync(
            request.Token,
            _identityService.HashPassword(request.NewPassword),
            now,
            cancellationToken);

        if (!consumed)
        {
            _logger.LogWarning(
                "Password reset token for user {UserId} could not be consumed (already used or expired concurrently).",
                user.Id);

            return new ResetPasswordResult(
                false,
                "Invalid or expired password reset link. Please request a new link.");
        }

        // Invalidate active sessions for security. Set-based UPDATE on purpose: loading the
        // rows would race the revoked_at concurrency token against a parallel refresh and
        // return 500 after the password was already changed.
        // Reason must stay inside ck_refresh_tokens_revoked_reason + MaxLength(20).
        var revokedSessions = await _context.RevokeUserRefreshTokensAsync(
            user.Id, "compromised", now, cancellationToken);

        _logger.LogInformation(
            "Password successfully reset for user {UserId} ({Email}). {RevokedSessions} active session(s) revoked.",
            user.Id, user.Email, revokedSessions);

        return new ResetPasswordResult(
            true,
            "Your password has been reset successfully. You may now log in with your new password.");
    }
}
