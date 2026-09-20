using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.Users.DTOs;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Users.Queries.GetUserSummary;

public class GetUserSummaryQueryHandler : IRequestHandler<GetUserSummaryQuery, UserSummaryDto>
{
    private readonly IApplicationDbContext _context;

    public GetUserSummaryQueryHandler(IApplicationDbContext context)
    {
        _context = context;
    }

    public async Task<UserSummaryDto> Handle(GetUserSummaryQuery request, CancellationToken cancellationToken)
    {
        // One indexed aggregation for every dashboard counter: the database
        // groups by (role, status) in a single roundtrip, the handler only sums.
        var groups = await _context.Users
            .AsNoTracking()
            .GroupBy(u => new { u.Role, u.Status })
            .Select(g => new { g.Key.Role, g.Key.Status, Count = g.Count() })
            .ToListAsync(cancellationToken);

        int Count(UserRole? role, UserStatus? status) =>
            groups
                .Where(g => (!role.HasValue || g.Role == role.Value) &&
                            (!status.HasValue || g.Status == status.Value))
                .Sum(g => g.Count);

        return new UserSummaryDto(
            Count(null, null),
            Count(null, UserStatus.Active),
            Count(null, UserStatus.Pending),
            Count(null, UserStatus.Inactive),
            Count(UserRole.Admin, null),
            Count(UserRole.Coordinator, null),
            Count(UserRole.Mentor, null),
            Count(UserRole.Student, null),
            Count(UserRole.HopeSchoolRepresentative, null));
    }
}
