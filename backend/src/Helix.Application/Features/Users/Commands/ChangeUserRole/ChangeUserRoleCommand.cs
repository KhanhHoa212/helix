using Helix.Application.Features.Users.DTOs;
using Helix.Domain.Enums;
using MediatR;

namespace Helix.Application.Features.Users.Commands.ChangeUserRole;

public record ChangeUserRoleCommand(long Id, UserRole Role) : IRequest<UserDto>;
