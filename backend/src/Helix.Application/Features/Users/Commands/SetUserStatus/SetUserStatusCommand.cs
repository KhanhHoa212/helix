using Helix.Application.Features.Users.DTOs;
using Helix.Domain.Enums;
using MediatR;

namespace Helix.Application.Features.Users.Commands.SetUserStatus;

public record SetUserStatusCommand(long Id, UserStatus Status) : IRequest<UserDto>;
