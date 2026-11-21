using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Users.DTOs;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Users.Commands.ChangeUserRole;

public class ChangeUserRoleCommandHandler : IRequestHandler<ChangeUserRoleCommand, UserDto>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;
    private readonly IAuditScope _auditScope;

    public ChangeUserRoleCommandHandler(
        IApplicationDbContext context,
        ICurrentUserService currentUser,
        IAuditScope auditScope)
    {
        _context = context;
        _currentUser = currentUser;
        _auditScope = auditScope;
    }

    public async Task<UserDto> Handle(ChangeUserRoleCommand request, CancellationToken cancellationToken)
    {
        var user = await _context.Users
            .FirstOrDefaultAsync(u => u.Id == request.Id, cancellationToken);
        if (user is null)
        {
            throw new NotFoundException(nameof(User), request.Id);
        }

        if (user.Role == request.Role)
        {
            return ToDto(user);
        }

        if (UserAdminGuards.IsSelf(_currentUser, request.Id))
        {
            throw new ConflictException("You cannot change your own role.", UserConflictCodes.SelfRoleChange);
        }

        await UserAdminGuards.EnsureRoleChangeKeepsAcademicLinksAsync(_context, user, request.Role, cancellationToken);

        var removesActiveAdmin = UserAdminGuards.RemovesActiveAdmin(user.Role, user.Status, request.Role, user.Status);

        var oldRole = user.Role;
        user.Role = request.Role;
        _auditScope.Enrich(request.Id.ToString(), $"Role: {oldRole} -> {request.Role}");
        await UserAdminGuards.SaveWithAdminRosterGuardAsync(
            _context, request.Id, removesActiveAdmin ? "demote" : null, beforeSave: null, cancellationToken);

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
