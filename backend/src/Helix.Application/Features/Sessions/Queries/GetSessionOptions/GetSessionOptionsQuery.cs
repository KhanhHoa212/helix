using Helix.Application.Features.Sessions.DTOs;
using MediatR;

namespace Helix.Application.Features.Sessions.Queries.GetSessionOptions;

public record GetSessionOptionsQuery : IRequest<SessionOptionsDto>;
