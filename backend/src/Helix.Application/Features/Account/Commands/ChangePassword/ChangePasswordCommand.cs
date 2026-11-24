using FluentValidation;
using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Identity;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Account.DTOs;
using MediatR;
using ValidationException = Helix.Application.Common.Exceptions.ValidationException;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace Helix.Application.Features.Account.Commands.ChangePassword;

/// <summary>
/// Changes the signed-in user's password after checking the current one. Every other session ends;
/// this device gets a new one. <see cref="CurrentRefreshToken"/>, <see cref="IpAddress"/> and
/// <see cref="UserAgent"/> come from the connection, never from the request body.
/// </summary>
public sealed record ChangePasswordCommand(
    string CurrentPassword,
    string NewPassword,
    string? CurrentRefreshToken = null,
    string? IpAddress = null,
    string? UserAgent = null) : IRequest<AccountSessionRenewal>, IAuditableCommand
{
    public string AuditAction => "Account.PasswordChanged";
    public string? AuditEntityType => "User";
}

public sealed class ChangePasswordCommandValidator : AbstractValidator<ChangePasswordCommand>
{
    public ChangePasswordCommandValidator()
    {
        RuleFor(x => x.CurrentPassword)
            .NotEmpty().WithMessage("Current password is required.")
            .MaximumLength(100).WithMessage("Current password is incorrect.");

        RuleFor(x => x.NewPassword).ValidNewPassword();
    }
}

public sealed class ChangePasswordCommandHandler : IRequestHandler<ChangePasswordCommand, AccountSessionRenewal>
{
    public const string WrongPasswordMessage = "Current password is incorrect.";
    public const string LockedMessage =
        "Too many incorrect attempts. Please wait 30 minutes or use Forgot password.";

    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;
    private readonly IIdentityService _identityService;
    private readonly ITokenService _tokenService;
    private readonly IDateTimeService _clock;
    private readonly IOutboxEmailProcessor _outboxProcessor;
    private readonly ILogger<ChangePasswordCommandHandler> _logger;
    private readonly INotificationRealtimeService? _realtime;

    public ChangePasswordCommandHandler(
        IApplicationDbContext context,
        ICurrentUserService currentUser,
        IIdentityService identityService,
        ITokenService tokenService,
        IDateTimeService clock,
        IOutboxEmailProcessor outboxProcessor,
        ILogger<ChangePasswordCommandHandler> logger,
        INotificationRealtimeService? realtime = null)
    {
        _realtime = realtime;
        _context = context;
        _currentUser = currentUser;
        _identityService = identityService;
        _tokenService = tokenService;
        _clock = clock;
        _outboxProcessor = outboxProcessor;
        _logger = logger;
    }

    public async Task<AccountSessionRenewal> Handle(ChangePasswordCommand request, CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(_context, _currentUser, cancellationToken);
        var user = await _context.Users
            .SingleOrDefaultAsync(u => u.Id == actor.Id, cancellationToken)
            ?? throw new UnauthorizedAccessException("The authenticated user no longer exists.");

        if (string.IsNullOrEmpty(user.PasswordHash))
        {
            throw new ConflictException(
                "This account has no password yet. Set a password instead.", AccountConflictCodes.PasswordNotSet);
        }

        var now = new DateTimeOffset(DateTime.SpecifyKind(_clock.UtcNow, DateTimeKind.Utc));

        // BR-01 also guards this endpoint: someone holding a stolen session must not be able to
        // guess the password without limit. While locked, the hash is not even checked.
        if (user.LockoutEnd is { } lockoutEnd && lockoutEnd > now)
        {
            _identityService.SimulatePasswordVerification(request.CurrentPassword);
            throw new ValidationException(nameof(request.CurrentPassword), LockedMessage, AccountConflictCodes.PasswordAttemptsLocked);
        }

        if (!_identityService.VerifyPassword(user.PasswordHash, request.CurrentPassword))
        {
            var attempt = await _context.RegisterFailedLoginAttemptAsync(
                user.Id,
                AccountRules.MaxFailedPasswordAttempts,
                now.AddMinutes(AccountRules.LockoutMinutes),
                now,
                cancellationToken);

            if (attempt is { LockoutEnd: { } until } && until > now)
            {
                _logger.LogWarning(
                    "User {UserId} locked until {LockoutEnd} after wrong current passwords on password change.",
                    user.Id, until);
                throw new ValidationException(nameof(request.CurrentPassword), LockedMessage, AccountConflictCodes.PasswordAttemptsLocked);
            }

            throw new ValidationException(nameof(request.CurrentPassword), WrongPasswordMessage, AccountConflictCodes.CurrentPasswordIncorrect);
        }

        if (_identityService.VerifyPassword(user.PasswordHash, request.NewPassword))
        {
            throw new ValidationException(nameof(request.NewPassword),
                "The new password must be different from the current password.", AccountConflictCodes.PasswordUnchanged);
        }

        var renewal = await AccountPasswordWriter.ApplyAsync(
            _context, _identityService, _tokenService, user, request.NewPassword, firstPassword: false,
            request.CurrentRefreshToken, request.IpAddress, request.UserAgent, now, cancellationToken, _realtime, _logger);

        _outboxProcessor.Trigger();
        _logger.LogInformation(
            "User {UserId} changed their password; {Count} other session(s) were ended.", user.Id, renewal.OtherSessionsEnded);
        return renewal;
    }
}
