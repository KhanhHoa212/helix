using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Domain.Entities;
using MediatR;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace Helix.Application.Features.Users.Commands.UnlinkGoogleAccount;

public class UnlinkGoogleAccountCommandHandler : IRequestHandler<UnlinkGoogleAccountCommand, Unit>
{
    private readonly IApplicationDbContext _context;
    private readonly IDateTimeService _clock;
    private readonly ILogger<UnlinkGoogleAccountCommandHandler> _logger;

    public UnlinkGoogleAccountCommandHandler(
        IApplicationDbContext context,
        IDateTimeService clock,
        ILogger<UnlinkGoogleAccountCommandHandler> logger)
    {
        _context = context;
        _clock = clock;
        _logger = logger;
    }

    public async Task<Unit> Handle(UnlinkGoogleAccountCommand request, CancellationToken cancellationToken)
    {
        var user = await _context.Users
            .SingleOrDefaultAsync(u => u.Id == request.UserId, cancellationToken)
            ?? throw new NotFoundException(nameof(User), request.UserId);

        if (string.IsNullOrEmpty(user.GoogleId))
        {
            throw new ConflictException("This account has no linked Google identity.", UserConflictCodes.GoogleNotLinked);
        }

        // An unlink means the person behind the Google sign-in is in question (or changing). End every
        // existing session (refresh tokens revoked, security version bumped so issued access tokens stop)
        // so nobody keeps the account through a session opened with the old identity. Same order as
        // SetUserStatus: if the save below fails, sessions are already ended and the link is kept — the
        // safe direction.
        var now = new DateTimeOffset(DateTime.SpecifyKind(_clock.UtcNow, DateTimeKind.Utc));
        await _context.RevokeUserRefreshTokensAsync(user.Id, "compromised", now, cancellationToken);

        user.GoogleId = null;
        await _context.SaveChangesAsync(cancellationToken);

        _logger.LogInformation(
            "Google identity unlinked from user {UserId} by an administrator; existing sessions were ended.", user.Id);
        return Unit.Value;
    }
}
