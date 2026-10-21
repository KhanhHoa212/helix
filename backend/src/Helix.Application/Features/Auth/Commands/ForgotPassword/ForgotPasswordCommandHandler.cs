using System.Security.Cryptography;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Notifications;
using MediatR;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace Helix.Application.Features.Auth.Commands.ForgotPassword;

public class ForgotPasswordCommandHandler : IRequestHandler<ForgotPasswordCommand, ForgotPasswordResult>
{
    private const int ResetTokenExpiryMinutes = 15;
    private const string GenericSuccessMessage =
        "If your email is registered in our system, you will receive a password reset link shortly.";

    private readonly IApplicationDbContext _context;
    private readonly IEmailService _emailService;
    private readonly IAppUrlService _appUrlService;
    private readonly IDateTimeService _clock;
    private readonly ILogger<ForgotPasswordCommandHandler> _logger;

    public ForgotPasswordCommandHandler(
        IApplicationDbContext context,
        IEmailService emailService,
        IAppUrlService appUrlService,
        IDateTimeService clock,
        ILogger<ForgotPasswordCommandHandler> logger)
    {
        _context = context;
        _emailService = emailService;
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
            .FirstOrDefaultAsync(u => u.Email.ToLower() == normalizedEmail, cancellationToken);

        // BR-04: Do not reveal whether the email exists.
        if (user is null)
        {
            return new ForgotPasswordResult(true, GenericSuccessMessage);
        }

        var token = GenerateSecureToken();
        var expiresAt = new DateTimeOffset(DateTime.SpecifyKind(_clock.UtcNow, DateTimeKind.Utc))
            .AddMinutes(ResetTokenExpiryMinutes);

        user.PasswordResetToken = token;
        user.PasswordResetTokenExpiresAt = expiresAt;

        await _context.SaveChangesAsync(cancellationToken);

        try
        {
            var resetUrl = _appUrlService.GetPasswordResetUrl(token);
            var (subject, body) = EmailTemplates.PasswordReset(
                user.FullName, user.Email, resetUrl);

            await _emailService.SendEmailAsync(user.Email, subject, body, cancellationToken);
            // Security: never log the reset URL/token — whoever reads the logs
            // could take over the account within the 15-minute window (BR-02).
            _logger.LogInformation(
                "Password reset link generated for user {UserId} ({Email}). Expires at {ExpiresAt}.",
                user.Id, user.Email, expiresAt);
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex,
                "Failed to dispatch password reset email to user {UserId} ({Email}).",
                user.Id, user.Email);
        }

        return new ForgotPasswordResult(true, GenericSuccessMessage);
    }

    private static string GenerateSecureToken()
    {
        var bytes = new byte[32];
        RandomNumberGenerator.Fill(bytes);
        return Convert.ToHexString(bytes).ToLowerInvariant();
    }
}
