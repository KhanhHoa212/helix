using Helix.Application.Common.Security;
using Helix.Application.Contracts.Identity;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Account.DTOs;
using Helix.Application.Features.Auth.Common;
using MediatR;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace Helix.Application.Features.Account.Commands.SignOutOtherDevices;

/// <summary>
/// Ends every session of the signed-in user except the device making the request (for example
/// after forgetting to sign out on a shared school computer).
/// </summary>
public sealed record SignOutOtherDevicesCommand(
    string? CurrentRefreshToken = null,
    string? IpAddress = null,
    string? UserAgent = null) : IRequest<AccountSessionRenewal>, IAuditableCommand
{
    public string AuditAction => "Account.OtherSessionsEnded";
    public string? AuditEntityType => "User";
}

public sealed class SignOutOtherDevicesCommandHandler : IRequestHandler<SignOutOtherDevicesCommand, AccountSessionRenewal>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;
    private readonly ITokenService _tokenService;
    private readonly IDateTimeService _clock;
    private readonly ILogger<SignOutOtherDevicesCommandHandler> _logger;
    private readonly INotificationRealtimeService? _realtime;

    public SignOutOtherDevicesCommandHandler(
        IApplicationDbContext context,
        ICurrentUserService currentUser,
        ITokenService tokenService,
        IDateTimeService clock,
        ILogger<SignOutOtherDevicesCommandHandler> logger,
        INotificationRealtimeService? realtime = null)
    {
        _realtime = realtime;
        _context = context;
        _currentUser = currentUser;
        _tokenService = tokenService;
        _clock = clock;
        _logger = logger;
    }

    public async Task<AccountSessionRenewal> Handle(SignOutOtherDevicesCommand request, CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(_context, _currentUser, cancellationToken);
        var user = await _context.Users
            .AsNoTracking()
            .SingleOrDefaultAsync(u => u.Id == actor.Id, cancellationToken)
            ?? throw new UnauthorizedAccessException("The authenticated user no longer exists.");

        var now = new DateTimeOffset(DateTime.SpecifyKind(_clock.UtcNow, DateTimeKind.Utc));
        AccountSessionRenewal? renewal = null;
        await _context.ExecuteInTransactionAsync(async token =>
        {
            renewal = await AccountSessionRenewer.EndAllAndRenewAsync(
                _context, _tokenService, user, request.CurrentRefreshToken, request.IpAddress, request.UserAgent, now, token);
        }, cancellationToken);

        await SessionRevocationNotifier.TryNotifyAsync(_realtime, user.Id, _logger);

        _logger.LogInformation(
            "User {UserId} signed out of other devices; {Count} session(s) were ended.", user.Id, renewal!.OtherSessionsEnded);
        return renewal;
    }
}
