using Helix.Application.Features.Auth.DTOs;
using MediatR;

namespace Helix.Application.Features.Auth.Commands.GoogleLogin;

public record GoogleLoginCommand(
    string Credential,
    string? IpAddress = null,
    string? UserAgent = null
) : IRequest<AuthResult>;
