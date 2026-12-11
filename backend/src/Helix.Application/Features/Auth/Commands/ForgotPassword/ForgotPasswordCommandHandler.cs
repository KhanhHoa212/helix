using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Notifications;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace Helix.Application.Features.Auth.Commands.ForgotPassword;

public class ForgotPasswordCommandHandler : IRequestHandler<ForgotPasswordCommand, ForgotPasswordResult>
{
    private const int ResetTokenExpiryMinutes = 15;

    /// <summary>Minimum time between two reset emails for the same account.</summary>
    internal static readonly TimeSpan ResendCooldown = TimeSpan.FromMinutes(2);
    private const string GenericSuccessMessage =
        "If your email is registered in our system, you will receive a password reset link shortly.";

    private readonly IApplicationDbContext _context;
    private readonly IOutboxEmailProcessor _outboxProcessor;
    private readonly IAppUrlService _appUrlService;
    private readonly IDateTimeService _clock;
    private readonly ILogger<ForgotPasswordCommandHandler> _logger;

    public ForgotPasswordCommandHandler(
        IApplicationDbContext context,
        IOutboxEmailProcessor outboxProcessor,
        IAppUrlService appUrlService,
        IDateTimeService clock,
        ILogger<ForgotPasswordCommandHandler> logger)
    {
        _context = context;
        _outboxProcessor = outboxProcessor;
        _appUrlService = appUrlService;
        _clock = clock;
        _logger = logger;
    }

    public async Task<ForgotPasswordResult> Handle(
        ForgotPasswordCommand request,
        CancellationToken cancellationToken)
    {
        var normalizedEmail = request.Email.Trim().ToLowerInvariant();

        var user = await _context.Users
            .AsNoTracking()
            .Where(u => u.Email.ToLower() == normalizedEmail && u.Status == UserStatus.Active)
            .Select(u => new { u.Id, u.FullName, u.Email })
            .FirstOrDefaultAsync(cancellationToken);

        // BR-04: do not reveal whether the email exists, neither in the answer nor in the timing.
        // An unknown email, or an account that is not Active (Pending or Inactive: it cannot log
        // in, so a reset link would only mislead), runs the same work as a known one (token,
        // template, one database statement) against user id 0, which cannot exist: the statement
        // matches no row and queues no email, but the round trip is spent on both paths.
        var isKnownAccount = user is not null;
        user ??= new { Id = 0L, FullName = string.Empty, Email = normalizedEmail };

        var now = new DateTimeOffset(DateTime.SpecifyKind(_clock.UtcNow, DateTimeKind.Utc));
        var expiresAt = now.AddMinutes(ResetTokenExpiryMinutes);

        // Only the hash is stored; the raw token exists solely in the emailed link.
        var (token, tokenHash) = OneTimeToken.Create();

        // BR-04: the mail goes through the outbox, so the request never waits on SMTP (whose
        // latency would reveal that the account exists). The worker clears the body once sent.
        var (subject, body) = EmailTemplates.PasswordReset(
            user.FullName, user.Email, _appUrlService.GetPasswordResetUrl(token));
        var email = new OutboxEmailJob
        {
            ToEmail = user.Email,
            Subject = subject,
            Body = body,
            ExpiresAt = expiresAt,
            Status = OutboxEmailStatus.Pending,
            CreatedAt = now,
            UpdatedAt = now
        };

        // Per-account cooldown: a link issued less than ResendCooldown ago is kept, so repeated
        // (even simultaneous) requests can neither flood the inbox nor invalidate the link the
        // user is about to open. "Issued before now - cooldown" means "expires no later than
        // now - cooldown + lifetime". The check, the token write and the email are one statement.
        var issued = await _context.IssuePasswordResetAsync(
            user.Id, tokenHash, expiresAt,
            replaceOnlyIfExpiringBy: now - ResendCooldown + TimeSpan.FromMinutes(ResetTokenExpiryMinutes),
            email, now, cancellationToken);
        if (!isKnownAccount)
        {
            return new ForgotPasswordResult(true, GenericSuccessMessage);
        }

        if (!issued)
        {
            _logger.LogInformation(
                "Password reset for user {UserId} skipped: a link was issued less than {Cooldown} ago.",
                user.Id, ResendCooldown);
            return new ForgotPasswordResult(true, GenericSuccessMessage);
        }

        _outboxProcessor.Trigger();

        // Security: never log the reset URL/token — whoever reads the logs
        // could take over the account within the 15-minute window (BR-02).
        _logger.LogInformation(
            "Password reset link queued for user {UserId} ({Email}). Expires at {ExpiresAt}.",
            user.Id, user.Email, expiresAt);

        return new ForgotPasswordResult(true, GenericSuccessMessage);
    }
}
