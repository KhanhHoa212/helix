using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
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

    public SetUserStatusCommandHandler(
        IApplicationDbContext context,
        ICurrentUserService currentUser,
        IAuditScope auditScope)
    {
        _context = context;
        _currentUser = currentUser;
        _auditScope = auditScope;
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
                : "You cannot change your own account status.");
        }

        if (user.Status == UserStatus.Active
            && request.Status != UserStatus.Active
            && user.Role == UserRole.Admin)
        {
            await UserAdminGuards.EnsureAnotherActiveAdminExistsAsync(_context, request.Id, "deactivate", cancellationToken);
        }

        // Pending accounts have no password yet; setting Active manually would leave
        // them unable to sign in or consume the activation link (BR-03).
        if (user.Status == UserStatus.Pending
            && request.Status == UserStatus.Active
            && string.IsNullOrEmpty(user.PasswordHash)
            && string.IsNullOrEmpty(user.GoogleId))
        {
            throw new ConflictException(
                "The account has not set a password yet. Resend the activation email instead of activating it manually.");
        }

        var oldStatus = user.Status;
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
        await _context.SaveChangesAsync(cancellationToken);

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
