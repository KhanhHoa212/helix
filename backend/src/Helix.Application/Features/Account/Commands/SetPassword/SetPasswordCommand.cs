using FluentValidation;
using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Identity;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Account.DTOs;
using MediatR;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace Helix.Application.Features.Account.Commands.SetPassword;

/// <summary>
/// Lets an account that signs in only with Google add a password. Refused once a password
/// exists (that is a password change, which checks the current password).
/// </summary>
public sealed record SetPasswordCommand(
    string NewPassword,
    string? CurrentRefreshToken = null,
    string? IpAddress = null,
    string? UserAgent = null) : IRequest<AccountSessionRenewal>, IAuditableCommand
{
    public string AuditAction => "Account.PasswordSet";
    public string? AuditEntityType => "User";
}

public sealed class SetPasswordCommandValidator : AbstractValidator<SetPasswordCommand>
{
    public SetPasswordCommandValidator()
    {
        RuleFor(x => x.NewPassword).ValidNewPassword();
    }
}

public sealed class SetPasswordCommandHandler : IRequestHandler<SetPasswordCommand, AccountSessionRenewal>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;
    private readonly IIdentityService _identityService;
    private readonly ITokenService _tokenService;
    private readonly IDateTimeService _clock;
    private readonly IOutboxEmailProcessor _outboxProcessor;
    private readonly ILogger<SetPasswordCommandHandler> _logger;
    private readonly INotificationRealtimeService? _realtime;

    public SetPasswordCommandHandler(
        IApplicationDbContext context,
        ICurrentUserService currentUser,
        IIdentityService identityService,
        ITokenService tokenService,
        IDateTimeService clock,
        IOutboxEmailProcessor outboxProcessor,
        ILogger<SetPasswordCommandHandler> logger,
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

    public async Task<AccountSessionRenewal> Handle(SetPasswordCommand request, CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(_context, _currentUser, cancellationToken);
        var user = await _context.Users
            .SingleOrDefaultAsync(u => u.Id == actor.Id, cancellationToken)
            ?? throw new UnauthorizedAccessException("The authenticated user no longer exists.");

        if (!string.IsNullOrEmpty(user.PasswordHash))
        {
            throw new ConflictException(
                "This account already has a password. Use change password instead.", AccountConflictCodes.PasswordAlreadySet);
        }

        var now = new DateTimeOffset(DateTime.SpecifyKind(_clock.UtcNow, DateTimeKind.Utc));
        var renewal = await AccountPasswordWriter.ApplyAsync(
            _context, _identityService, _tokenService, user, request.NewPassword, firstPassword: true,
            request.CurrentRefreshToken, request.IpAddress, request.UserAgent, now, cancellationToken, _realtime, _logger);

        _outboxProcessor.Trigger();
        _logger.LogInformation(
            "User {UserId} set a first password; {Count} other session(s) were ended.", user.Id, renewal.OtherSessionsEnded);
        return renewal;
    }
}
