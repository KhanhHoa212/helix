using Helix.Application.Common.Security;
using Helix.Application.Features.Users.DTOs;
using Helix.Domain.Enums;
using MediatR;

namespace Helix.Application.Features.Users.Commands.SetUserStatus;

public record SetUserStatusCommand(long Id, UserStatus Status) : IRequest<UserDto>, IAuditableCommand
{
    public string AuditAction => "User.StatusChanged";

    public string? AuditEntityType => "User";

    public string? AuditEntityId => Id.ToString();

    public string? AuditDetails => $"Status -> {Status}";
}
