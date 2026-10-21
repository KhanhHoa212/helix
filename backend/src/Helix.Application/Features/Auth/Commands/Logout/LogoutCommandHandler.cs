using Helix.Application.Contracts.Identity;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using MediatR;

namespace Helix.Application.Features.Auth.Commands.Logout;

public class LogoutCommandHandler : IRequestHandler<LogoutCommand, bool>
{
    private readonly IApplicationDbContext _context;
    private readonly ITokenService _tokenService;
    private readonly IDateTimeService _clock;

    public LogoutCommandHandler(
        IApplicationDbContext context,
        ITokenService tokenService,
        IDateTimeService clock)
    {
        _context = context;
        _tokenService = tokenService;
        _clock = clock;
    }

    public async Task<bool> Handle(LogoutCommand request, CancellationToken cancellationToken)
    {
        if (string.IsNullOrWhiteSpace(request.Token))
        {
            return true;
        }

        var now = new DateTimeOffset(DateTime.SpecifyKind(_clock.UtcNow, DateTimeKind.Utc));
        var tokenHash = _tokenService.HashRefreshToken(request.Token);

        // Revoke the whole rotation family in one set-based statement. If a refresh rotated
        // this token just before logout read it, the successor would otherwise stay active
        // and a late Set-Cookie could resurrect the session after the user signed out.
        await _context.RevokeRefreshTokenChainAsync(tokenHash, "logout", now, cancellationToken);

        return true;
    }
}
