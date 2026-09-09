using MediatR;

namespace Helix.Application.Features.Auth.Commands.Logout;

public record LogoutCommand(string? Token) : IRequest<bool>;
