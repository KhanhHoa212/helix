using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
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

    public UpdateUserCommandHandler(
        IApplicationDbContext context,
        ICurrentUserService currentUser)
    {
        _context = context;
        _currentUser = currentUser;
    }

    public async Task<UserDto> Handle(UpdateUserCommand request, CancellationToken cancellationToken)
    {
        var user = await _context.Users
            .FirstOrDefaultAsync(u => u.Id == request.Id, cancellationToken);

        if (user is null)
        {
            throw new NotFoundException(nameof(User), request.Id);
        }

        var isSelf = UserAdminGuards.IsSelf(_currentUser, request.Id);

        // Guard role changes
        if (user.Role != request.Role)
        {
            if (isSelf)
            {
                throw new ConflictException("You cannot change your own role.");
            }

            if (user.Role == UserRole.Admin)
            {
                await UserAdminGuards.EnsureAnotherActiveAdminExistsAsync(
                    _context, request.Id, "demote", cancellationToken);
            }
        }

        // Guard status changes
        if (user.Status != request.Status)
        {
            if (request.Status == UserStatus.Inactive && isSelf)
            {
                throw new ConflictException("You cannot deactivate your own account.");
            }

            if (user.Role == UserRole.Admin && request.Status == UserStatus.Inactive)
            {
                await UserAdminGuards.EnsureAnotherActiveAdminExistsAsync(
                    _context, request.Id, "deactivate", cancellationToken);
            }
        }

        user.FullName = request.FullName.Trim();
        user.Phone = string.IsNullOrWhiteSpace(request.Phone) ? null : request.Phone.Trim();
        user.Role = request.Role;
        user.Status = request.Status;

        await _context.SaveChangesAsync(cancellationToken);

        return new UserDto(
            user.Id,
            user.FullName,
            user.Email,
            user.Phone,
            user.Role,
            user.Status,
            user.AvatarUrl,
            user.CreatedAt,
            user.UpdatedAt
        );
    }
}
