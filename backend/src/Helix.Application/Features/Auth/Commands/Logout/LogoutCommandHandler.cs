using Helix.Application.Contracts.Identity;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using MediatR;
using Microsoft.EntityFrameworkCore;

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

        var token = await _context.RefreshTokens
            .FirstOrDefaultAsync(rt => rt.Token == _tokenService.HashRefreshToken(request.Token), cancellationToken);

        if (token != null && !token.IsRevoked)
        {
            token.IsRevoked = true;
            token.RevokedAt = new DateTimeOffset(DateTime.SpecifyKind(_clock.UtcNow, DateTimeKind.Utc));
            token.RevokedReason = "logout";

            try
            {
                await _context.SaveChangesAsync(cancellationToken);
            }
            catch (DbUpdateConcurrencyException)
            {
                // A concurrent refresh/logout already revoked this token — logout is idempotent.
            }
        }

        return true;
    }
}
