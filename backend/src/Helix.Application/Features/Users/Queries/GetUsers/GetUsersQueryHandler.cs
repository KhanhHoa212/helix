using Helix.Application.Common.Responses;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.Users.DTOs;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Users.Queries.GetUsers;

public class GetUsersQueryHandler : IRequestHandler<GetUsersQuery, PagedResponse<UserDto>>
{
    private readonly IApplicationDbContext _context;

    public GetUsersQueryHandler(IApplicationDbContext context)
    {
        _context = context;
    }

    public async Task<PagedResponse<UserDto>> Handle(GetUsersQuery request, CancellationToken cancellationToken)
    {
        var query = _context.Users
            .AsNoTracking()
            .AsQueryable();

        if (request.Role.HasValue)
        {
            query = query.Where(u => u.Role == request.Role.Value);
        }

        if (request.Status.HasValue)
        {
            query = query.Where(u => u.Status == request.Status.Value);
        }

        if (!string.IsNullOrWhiteSpace(request.SearchTerm))
        {
            var search = request.SearchTerm.Trim().ToLower();
            query = query.Where(u => u.FullName.ToLower().Contains(search) ||
                                     u.Email.ToLower().Contains(search));
        }

        if (request.CreatedFrom.HasValue)
        {
            query = query.Where(u => u.CreatedAt >= request.CreatedFrom.Value);
        }

        if (request.CreatedTo.HasValue)
        {
            query = query.Where(u => u.CreatedAt <= request.CreatedTo.Value);
        }

        var totalCount = await query.CountAsync(cancellationToken);

        var pageNumber = request.PageNumber > 0 ? request.PageNumber : 1;
        var pageSize = request.PageSize > 0 ? request.PageSize : 20;

        // Ordering priorities:
        // 1. By Role hierarchy: Admin -> Coordinator -> Mentor -> Student -> HopeSchoolRepresentative
        // 2. By Status: Active first -> Pending -> Inactive
        // 3. Deterministic tie-breaker: Newest CreatedAt, then Id
        var items = await query
            .OrderBy(u => u.Role == UserRole.Admin ? 1 :
                          u.Role == UserRole.Coordinator ? 2 :
                          u.Role == UserRole.Mentor ? 3 :
                          u.Role == UserRole.Student ? 4 :
                          u.Role == UserRole.HopeSchoolRepresentative ? 5 : 6)
            .ThenBy(u => u.Status == UserStatus.Active ? 0 :
                         u.Status == UserStatus.Pending ? 1 : 2)
            .ThenByDescending(u => u.CreatedAt)
            .ThenByDescending(u => u.Id)
            .Skip((pageNumber - 1) * pageSize)
            .Take(pageSize)
            .Select(u => new UserDto(
                u.Id,
                u.FullName,
                u.Email,
                u.Phone,
                u.Role,
                u.Status,
                u.AvatarUrl,
                u.CreatedAt,
                u.UpdatedAt,
                u.GoogleId != null
            ))
            .ToListAsync(cancellationToken);

        return new PagedResponse<UserDto>
        {
            Items = items,
            PageNumber = pageNumber,
            PageSize = pageSize,
            TotalCount = totalCount
        };
    }
}

