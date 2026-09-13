using Helix.Application.Common.Responses;
using Helix.Application.Features.Users.DTOs;
using Helix.Domain.Enums;
using MediatR;

namespace Helix.Application.Features.Users.Queries.GetUsers;

public record GetUsersQuery(
    UserRole? Role = null,
    UserStatus? Status = null,
    string? SearchTerm = null,
    DateTimeOffset? CreatedFrom = null,
    DateTimeOffset? CreatedTo = null,
    int PageNumber = 1,
    int PageSize = 20
) : IRequest<PagedResponse<UserDto>>;

