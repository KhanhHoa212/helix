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

namespace Helix.Application.Features.Users.Commands.UpdateUser;

public class UpdateUserCommandHandler : IRequestHandler<UpdateUserCommand, UserDto>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;
    private readonly IAuditScope _auditScope;
    private readonly IDateTimeService _clock;
    private readonly INotificationRealtimeService? _realtime;

    public UpdateUserCommandHandler(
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

    public async Task<UserDto> Handle(UpdateUserCommand request, CancellationToken cancellationToken)
    {
        var user = await _context.Users
            .FirstOrDefaultAsync(u => u.Id == request.Id, cancellationToken);

        if (user is null)
        {
            throw new NotFoundException(nameof(User), request.Id);
        }

        // The edit form carries status and role, so a form opened before another admin changed the
        // account (for example deactivated it) must not write its stale values back. Checked before
        // any guard so a stale request has no side effects.
        if (user.UpdatedAt != request.ExpectedUpdatedAt)
        {
            throw new ConflictException(
                "This account was changed by someone else. Reload it and try again.", UserConflictCodes.Changed);
        }

        var isSelf = UserAdminGuards.IsSelf(_currentUser, request.Id);
        var removesActiveAdmin = UserAdminGuards.RemovesActiveAdmin(user.Role, user.Status, request.Role, request.Status);
        Func<CancellationToken, Task>? endSessions = null;

        // Guard role changes
        if (user.Role != request.Role && isSelf)
        {
            throw new ConflictException("You cannot change your own role.", UserConflictCodes.SelfRoleChange);
        }

        await UserAdminGuards.EnsureRoleChangeKeepsAcademicLinksAsync(_context, user, request.Role, cancellationToken);

        // Guard status changes. Status is part of account access, so the edit form
        // must enforce the same rules as the dedicated status endpoint.
        if (user.Status != request.Status)
        {
            if (isSelf)
            {
                throw new ConflictException(request.Status == UserStatus.Inactive
                    ? "You cannot deactivate your own account."
                    : "You cannot change your own account status.", UserConflictCodes.SelfStatusChange);
            }

            await UserAdminGuards.EnsureStatusChangeKeepsAcademicLinksAsync(_context, user, request.Status, cancellationToken);

            // Any account without a password or Google identity cannot sign in. Activating it
            // manually would also clear the activation token and leave it unrecoverable.
            UserAdminGuards.EnsureCanActivate(user, request.Status);

            if (user.Status == UserStatus.Active && request.Status != UserStatus.Active)
            {
                var now = new DateTimeOffset(DateTime.SpecifyKind(_clock.UtcNow, DateTimeKind.Utc));
                // Runs with the save (inside the admin-roster lock when an Admin is removed), so a refused
                // or failed change never ends the sessions of an account that stays active.
                endSessions = token => _context.RevokeUserRefreshTokensAsync(user.Id, "compromised", now, token);
            }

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
        }

        var newFullName = request.FullName.Trim();
        var newPhone = string.IsNullOrWhiteSpace(request.Phone) ? null : request.Phone.Trim();

        var changes = new List<string>();
        if (!string.Equals(user.FullName, newFullName, StringComparison.Ordinal))
        {
            changes.Add($"FullName: '{user.FullName}' -> '{newFullName}'");
        }
        if (!string.Equals(user.Phone, newPhone, StringComparison.Ordinal))
        {
            changes.Add($"Phone: '{user.Phone ?? "-"}' -> '{newPhone ?? "-"}'");
        }
        if (user.Role != request.Role)
        {
            changes.Add($"Role: {user.Role} -> {request.Role}");
        }
        if (user.Status != request.Status)
        {
            changes.Add($"Status: {user.Status} -> {request.Status}");
        }

        user.FullName = newFullName;
        user.Phone = newPhone;
        user.Role = request.Role;
        user.Status = request.Status;

        // One change per line: the audit UI renders Details with preserved line breaks.
        _auditScope.Enrich(
            request.Id.ToString(),
            changes.Count > 0 ? string.Join("\n", changes) : "No changes");

        await UserAdminGuards.SaveWithAdminRosterGuardAsync(
            _context,
            request.Id,
            removesActiveAdmin ? (request.Role != UserRole.Admin ? "demote" : "deactivate") : null,
            endSessions,
            cancellationToken);

        if (endSessions is not null)
        {
            await SessionRevocationNotifier.TryNotifyAsync(_realtime, user.Id, logger: null);
        }

        return new UserDto(
            user.Id,
            user.FullName,
            user.Email,
            user.Phone,
            user.Role,
            user.Status,
            user.AvatarUrl,
            user.CreatedAt,
            user.UpdatedAt,
            user.GoogleId != null
        );
    }
}
