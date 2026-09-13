using Helix.Application.Features.Users.DTOs;
using MediatR;

namespace Helix.Application.Features.Users.Queries.GetUserById;

public record GetUserByIdQuery(long Id) : IRequest<UserDto>;
