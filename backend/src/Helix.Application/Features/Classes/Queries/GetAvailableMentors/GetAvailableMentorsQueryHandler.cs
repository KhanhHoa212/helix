using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.Classes.DTOs;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Classes.Queries.GetAvailableMentors;

public class GetAvailableMentorsQueryHandler : IRequestHandler<GetAvailableMentorsQuery, IReadOnlyList<AvailableMentorDto>>
{
    private readonly IApplicationDbContext _context;

    public GetAvailableMentorsQueryHandler(IApplicationDbContext context)
    {
        _context = context;
    }

    public async Task<IReadOnlyList<AvailableMentorDto>> Handle(GetAvailableMentorsQuery request, CancellationToken cancellationToken)
    {
        var mentors = await _context.Users
            .AsNoTracking()
            .Where(u => u.Role == UserRole.Mentor && u.Status == UserStatus.Active)
            .OrderBy(u => u.FullName)
            .Select(u => new AvailableMentorDto(
                u.Id,
                u.FullName,
                u.Email,
                u.Phone,
                u.AvatarUrl,
                _context.Classes.Count(c => c.MentorId == u.Id && (c.Status == ClassStatus.Upcoming || c.Status == ClassStatus.InProgress))
            ))
            .ToListAsync(cancellationToken);

        return mentors;
    }
}
