using Helix.Application.Features.Users.DTOs;
using MediatR;

namespace Helix.Application.Features.Users.Queries.GetUserSummary;

public record GetUserSummaryQuery() : IRequest<UserSummaryDto>;
