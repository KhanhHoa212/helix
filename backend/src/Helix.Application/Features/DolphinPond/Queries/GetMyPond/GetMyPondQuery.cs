using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.DolphinPond.DTOs;
using MediatR;

namespace Helix.Application.Features.DolphinPond.Queries.GetMyPond;

public sealed record GetMyPondQuery : IRequest<PondStateDto>;

public sealed class GetMyPondQueryHandler : IRequestHandler<GetMyPondQuery, PondStateDto>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;
    private readonly IDateTimeService _clock;

    public GetMyPondQueryHandler(IApplicationDbContext context, ICurrentUserService currentUser, IDateTimeService clock)
    {
        _context = context;
        _currentUser = currentUser;
        _clock = clock;
    }

    public Task<PondStateDto> Handle(GetMyPondQuery request, CancellationToken cancellationToken) =>
        PondStateReader.ReadAsync(
            _context,
            PondStateReader.RequireStudentId(_currentUser),
            PondCatalog.VietnamDate(_clock.UtcNow),
            cancellationToken);
}
