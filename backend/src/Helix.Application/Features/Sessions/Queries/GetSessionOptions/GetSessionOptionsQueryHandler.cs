using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Sessions.DTOs;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Sessions.Queries.GetSessionOptions;

public class GetSessionOptionsQueryHandler : IRequestHandler<GetSessionOptionsQuery, SessionOptionsDto>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;

    public GetSessionOptionsQueryHandler(IApplicationDbContext context, ICurrentUserService currentUser)
    {
        _context = context;
        _currentUser = currentUser;
    }

    public async Task<SessionOptionsDto> Handle(
        GetSessionOptionsQuery request,
        CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(_context, _currentUser, cancellationToken);
        if (actor.Role is not (UserRole.Admin or UserRole.Coordinator))
        {
            throw new ForbiddenAccessException("Only coordinators or administrators may load scheduling options.");
        }

        // Lookup endpoints are exempt from pagination, but unbounded ToList
        // over growing tables is a slow leak — cap explicitly (200 covers any
        // realistic scheduling UI; raise deliberately if the product needs more).
        const int OptionLimit = 200;

        var classes = await _context.Classes
            .AsNoTracking()
            .OrderBy(item => item.Course.Program.Name)
            .ThenBy(item => item.Course.Name)
            .ThenBy(item => item.Name)
            .Take(OptionLimit)
            .Select(item => new SessionClassOptionDto(
                item.Id,
                item.Name,
                item.CourseId,
                item.Course.Name,
                item.Course.ProgramId,
                item.Course.Program.Name,
                item.Status != ClassStatus.Completed && item.Status != ClassStatus.Archived
                    && item.Course.Status == CourseStatus.Active
                    && item.Course.Program.Status != ProgramStatus.Completed
                    && item.Course.Program.Status != ProgramStatus.Archived))
            .ToListAsync(cancellationToken);

        var mentors = await _context.Users
            .AsNoTracking()
            .Where(user => user.Role == UserRole.Mentor && user.Status == UserStatus.Active)
            .OrderBy(user => user.FullName)
            .Take(OptionLimit)
            .Select(user => new SessionMentorOptionDto(user.Id, user.FullName))
            .ToListAsync(cancellationToken);

        return new SessionOptionsDto(classes, mentors);
    }
}
