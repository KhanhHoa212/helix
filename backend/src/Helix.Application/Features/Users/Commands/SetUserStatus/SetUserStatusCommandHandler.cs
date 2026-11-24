using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Auth.Common;
using Helix.Application.Features.Users.DTOs;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Users.Commands.SetUserStatus;

public class SetUserStatusCommandHandler : IRequestHandler<SetUserStatusCommand, UserDto>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;
    private readonly IAuditScope _auditScope;
    private readonly IDateTimeService _clock;
    private readonly INotificationRealtimeService? _realtime;

    public SetUserStatusCommandHandler(
        IApplicationDbContext context,
        ICurrentUserService currentUser,
        IAuditScope auditScope,
        IDateTimeService clock,
        INotificationRealtimeService? realtime = null)
    {
        _realtime = realtime;
        _context = context;
        _currentUser = currentUser;
        _auditScope = auditScope;
        _clock = clock;
    }

    public async Task<UserDto> Handle(SetUserStatusCommand request, CancellationToken cancellationToken)
    {
        var user = await _context.Users
            .FirstOrDefaultAsync(u => u.Id == request.Id, cancellationToken);
        if (user is null)
        {
            throw new NotFoundException(nameof(User), request.Id);
        }

        if (user.Status == request.Status)
        {
            return ToDto(user);
        }

        if (UserAdminGuards.IsSelf(_currentUser, request.Id) && request.Status != UserStatus.Active)
        {
            throw new ConflictException(request.Status == UserStatus.Inactive
                ? "You cannot deactivate your own account."
                : "You cannot change your own account status.", UserConflictCodes.SelfStatusChange);
        }

        await UserAdminGuards.EnsureStatusChangeKeepsAcademicLinksAsync(_context, user, request.Status, cancellationToken);

        // Any account without a password or Google identity cannot sign in. Activating it
        // manually would also clear the activation token and leave it unrecoverable.
        UserAdminGuards.EnsureCanActivate(user, request.Status);

        var oldStatus = user.Status;
        var removesActiveAdmin = UserAdminGuards.RemovesActiveAdmin(user.Role, oldStatus, user.Role, request.Status);
        Func<CancellationToken, Task>? endSessions = null;
        if (oldStatus == UserStatus.Active && request.Status != UserStatus.Active)
        {
            var now = new DateTimeOffset(DateTime.SpecifyKind(_clock.UtcNow, DateTimeKind.Utc));
            // Runs with the save (inside the admin-roster lock when an Admin is deactivated), so a refused
            // or failed change never ends the sessions of an account that stays active.
            endSessions = token => _context.RevokeUserRefreshTokensAsync(user.Id, "compromised", now, token);
        }

        user.Status = request.Status;

        if (request.Status != UserStatus.Pending)
        {
            user.ActivationToken = null;
            user.ActivationTokenExpiresAt = null;
        }

        if (request.Status == UserStatus.Active)
        {
            user.FailedLoginAttempts = 0;
            user.LockoutEnd = null;
        }

        _auditScope.Enrich(request.Id.ToString(), $"Status: {oldStatus} -> {request.Status}");
        await UserAdminGuards.SaveWithAdminRosterGuardAsync(
            _context, request.Id, removesActiveAdmin ? "deactivate" : null, endSessions, cancellationToken);

        if (endSessions is not null)
        {
            await SessionRevocationNotifier.TryNotifyAsync(_realtime, user.Id, logger: null);
        }

        return ToDto(user);
    }

    private static UserDto ToDto(User user) => new(
        user.Id,
        user.FullName,
        user.Email,
        user.Phone,
        user.Role,
        user.Status,
        user.AvatarUrl,
        user.CreatedAt,
        user.UpdatedAt);
}
