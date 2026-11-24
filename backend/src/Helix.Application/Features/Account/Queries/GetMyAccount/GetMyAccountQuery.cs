using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Account.DTOs;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Account.Queries.GetMyAccount;

/// <summary>The current user's own account. The id always comes from the JWT, never from the request.</summary>
public sealed record GetMyAccountQuery : IRequest<AccountProfileDto>;

public sealed class GetMyAccountQueryHandler : IRequestHandler<GetMyAccountQuery, AccountProfileDto>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;

    public GetMyAccountQueryHandler(IApplicationDbContext context, ICurrentUserService currentUser)
    {
        _context = context;
        _currentUser = currentUser;
    }

    public async Task<AccountProfileDto> Handle(GetMyAccountQuery request, CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(_context, _currentUser, cancellationToken);
        var user = await _context.Users
            .AsNoTracking()
            .SingleOrDefaultAsync(u => u.Id == actor.Id, cancellationToken)
            ?? throw new UnauthorizedAccessException("The authenticated user no longer exists.");

        return AccountProfileDto.From(user);
    }
}
