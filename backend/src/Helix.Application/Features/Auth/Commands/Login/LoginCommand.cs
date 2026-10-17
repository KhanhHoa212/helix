using Helix.Application.Features.Auth.DTOs;
using MediatR;

namespace Helix.Application.Features.Auth.Commands.Login;

public record LoginCommand(
    string Email,
    string Password,
    string? IpAddress = null,
    string? UserAgent = null) : IRequest<LoginResponse>;

public record LoginResponse(string AccessToken, string RefreshToken, DateTimeOffset ExpiresAt, AuthUserDto User);
