using MediatR;

namespace Helix.Application.Features.Auth.Commands.Login;

public class LoginCommandHandler : IRequestHandler<LoginCommand, LoginResponse>
{
    // TODO: Inject IIdentityService and ITokenService

    public async Task<LoginResponse> Handle(LoginCommand request, CancellationToken cancellationToken)
    {
        // TODO: Implement authentication logic
        throw new NotImplementedException("Login functionality will be implemented in the Auth feature.");
    }
}
