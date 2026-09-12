using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Assignments.DTOs;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Assignments.Queries.GetAssignmentOptions;

public class GetAssignmentOptionsQueryHandler : IRequestHandler<GetAssignmentOptionsQuery, AssignmentOptionsDto>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;

    public GetAssignmentOptionsQueryHandler(IApplicationDbContext context, ICurrentUserService currentUser)
    {
        _context = context;
        _currentUser = currentUser;
    }

    public async Task<AssignmentOptionsDto> Handle(GetAssignmentOptionsQuery request, CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(_context, _currentUser, cancellationToken);
        if (actor.Role != UserRole.Mentor)
        {
            throw new ForbiddenAccessException("Only mentors may load assignment options.");
        }

        var classes = await _context.Classes
            .AsNoTracking()
            .Where(item => item.MentorId == actor.Id
                && item.Status != ClassStatus.Completed
                && item.Status != ClassStatus.Archived)
            .OrderBy(item => item.Name)
            .Select(item => new AssignmentOptionDto(item.Id, item.Name))
            .ToListAsync(cancellationToken);

        var skills = await _context.SkillAreas
            .AsNoTracking()
            .OrderBy(item => item.Name)
            .Select(item => new AssignmentOptionDto(item.Id, item.Name))
            .ToListAsync(cancellationToken);

        return new AssignmentOptionsDto(classes, skills);
    }
}
