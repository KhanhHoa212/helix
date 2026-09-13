using Helix.Application.Features.Users.DTOs;
using Helix.Domain.Enums;
using MediatR;

namespace Helix.Application.Features.Users.Commands.UpdateUser;

public record UpdateUserCommand(
    long Id,
    string FullName,
    string? Phone,
    UserRole Role,
    UserStatus Status
) : IRequest<UserDto>;
