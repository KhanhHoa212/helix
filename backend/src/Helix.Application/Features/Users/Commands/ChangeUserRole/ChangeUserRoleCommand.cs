using Helix.Application.Common.Security;
using Helix.Application.Features.Users.DTOs;
using Helix.Domain.Enums;
using MediatR;

namespace Helix.Application.Features.Users.Commands.ChangeUserRole;

public record ChangeUserRoleCommand(long Id, UserRole Role) : IRequest<UserDto>, IAuditableCommand
{
    public string AuditAction => "User.RoleChanged";

    public string? AuditEntityType => "User";

    public string? AuditEntityId => Id.ToString();

    public string? AuditDetails => $"Role -> {Role}";
}
