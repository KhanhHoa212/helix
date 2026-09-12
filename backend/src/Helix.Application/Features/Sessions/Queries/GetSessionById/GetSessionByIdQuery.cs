using Helix.Application.Features.Sessions.DTOs;
using MediatR;

namespace Helix.Application.Features.Sessions.Queries.GetSessionById;

public record GetSessionByIdQuery(long SessionId) : IRequest<SessionDto>;
