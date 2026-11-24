using Helix.Application.Common.Security;
using Helix.Application.Features.Users.DTOs;
using Helix.Domain.Enums;
using MediatR;

namespace Helix.Application.Features.Users.Commands.UpdateUser;

public record UpdateUserCommand(
    long Id,
    string FullName,
    string? Phone,
    UserRole Role,
    UserStatus Status,
    DateTimeOffset ExpectedUpdatedAt
) : IRequest<UserDto>, IAuditableCommand
{
    public string AuditAction => "User.Updated";

    public string? AuditEntityType => "User";

    public string? AuditEntityId => Id.ToString();
}
