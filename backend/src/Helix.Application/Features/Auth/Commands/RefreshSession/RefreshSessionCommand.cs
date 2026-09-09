using Helix.Application.Features.Auth.DTOs;
using MediatR;

namespace Helix.Application.Features.Auth.Commands.RefreshSession;

public record RefreshSessionCommand(
    string Token,
    string? IpAddress = null,
    string? UserAgent = null
) : IRequest<AuthResult>;
