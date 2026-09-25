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

        if (request.Status == UserStatus.Inactive && UserAdminGuards.IsSelf(_currentUser, request.Id))
        {
            throw new ConflictException("You cannot deactivate your own account.");
        }

        if (user.Role == UserRole.Admin && request.Status == UserStatus.Inactive)
        {
            await UserAdminGuards.EnsureAnotherActiveAdminExistsAsync(_context, request.Id, "deactivate", cancellationToken);
        }

        var oldStatus = user.Status;
        user.Status = request.Status;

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
