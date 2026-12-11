using Helix.Application.Common.Security;
using Helix.Application.Contracts.Identity;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Auth.Common;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace Helix.Application.Features.Auth.Commands.ResetPassword;

public class ResetPasswordCommandHandler : IRequestHandler<ResetPasswordCommand, ResetPasswordResult>
{
    private readonly IApplicationDbContext _context;
    private readonly IIdentityService _identityService;
    private readonly IDateTimeService _clock;
    private readonly ICurrentUserService _currentUser;
    private readonly ILogger<ResetPasswordCommandHandler> _logger;
    private readonly INotificationRealtimeService? _realtime;

    public ResetPasswordCommandHandler(
        IApplicationDbContext context,
        IIdentityService identityService,
        IDateTimeService clock,
        ICurrentUserService currentUser,
        ILogger<ResetPasswordCommandHandler> logger,
        INotificationRealtimeService? realtime = null)
    {
        _realtime = realtime;
        _context = context;
        _identityService = identityService;
        _clock = clock;
        _currentUser = currentUser;
        _logger = logger;
    }

    public async Task<ResetPasswordResult> Handle(
        ResetPasswordCommand request,
        CancellationToken cancellationToken)
    {
        var now = new DateTimeOffset(DateTime.SpecifyKind(_clock.UtcNow, DateTimeKind.Utc));

        // Only the hash is stored; the raw token exists solely in the emailed link.
        var tokenHash = OneTimeToken.Hash(request.Token);
        var user = await _context.Users
            .FirstOrDefaultAsync(u => u.PasswordResetToken == tokenHash, cancellationToken);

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

        // ── Only an Active account can use a link ───────────────────────────
        // A link issued before the account was deactivated (or one that is still Pending) is
        // dropped: the account cannot log in, and a password on a Pending import account would
        // stop its cleanup if the import row is rejected.
        if (user.Status != UserStatus.Active)
        {
            user.PasswordResetToken = null;
            user.PasswordResetTokenExpiresAt = null;
            await _context.SaveChangesAsync(cancellationToken);

            _logger.LogWarning(
                "Password reset link for user {UserId} rejected: the account status is {Status}.",
                user.Id, user.Status);

            return new ResetPasswordResult(
                false,
                "Invalid or expired password reset link. Please request a new link.");
        }

        // ── Atomic single-use consume + end of every session (BR-02) ───────
        // One statement: the password change, the revocation of every refresh token and the
        // security-version bump (which kills issued access tokens) commit or fail together.
        // Two concurrent submissions with the same link can only succeed once.
        var consumed = await _context.ConsumePasswordResetTokenAsync(
            tokenHash,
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

        // Every session was just ended: tell the user's connected devices so they sign out now.
        await SessionRevocationNotifier.TryNotifyAsync(_realtime, user.Id, _logger);

        // The reset itself is one atomic SQL statement, so the audit row is a separate save right
        // after it. The password is already changed at this point, so a failed audit write must
        // not turn a successful reset into an error: it is logged instead.
        try
        {
            _context.AuditLogs.Add(AuthAuditLog.ForSelf(
                AuthAuditLog.PasswordReset, user.Id, "Password reset via emailed link", _currentUser));
            await _context.SaveChangesAsync(cancellationToken);
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Could not write the password-reset audit record for user {UserId}.", user.Id);
        }

        _logger.LogInformation(
            "Password successfully reset for user {UserId} ({Email}); every session was ended.",
            user.Id, user.Email);

        return new ResetPasswordResult(
            true,
            "Your password has been reset successfully. You may now log in with your new password.");
    }
}
