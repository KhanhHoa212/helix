using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Responses;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Assignments.DTOs;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Assignments.Queries.GetAssignments;

public class GetAssignmentsQueryHandler : IRequestHandler<GetAssignmentsQuery, PagedResponse<AssignmentDto>>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;
    private readonly IDateTimeService _clock;

    public GetAssignmentsQueryHandler(IApplicationDbContext context, ICurrentUserService currentUser, IDateTimeService clock)
    {
        _context = context;
        _currentUser = currentUser;
        _clock = clock;
    }

    public async Task<PagedResponse<AssignmentDto>> Handle(GetAssignmentsQuery request, CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(_context, _currentUser, cancellationToken);
        var query = _context.Assignments.AsNoTracking();
        var now = new DateTimeOffset(DateTime.SpecifyKind(_clock.UtcNow, DateTimeKind.Utc));

        query = actor.Role switch
        {
            UserRole.Mentor => query.Where(item => item.Class.MentorId == actor.Id),
            UserRole.Student => query.Where(item =>
                item.Status != AssignmentStatus.Draft
                && item.Class.Enrollments.Any(enrollment =>
                    enrollment.StudentId == actor.Id && enrollment.Status == EnrollmentStatus.Active)),
            _ => throw new ForbiddenAccessException("Only mentors and students may list assignments.")
        };

        if (request.ClassId.HasValue)
        {
            query = query.Where(item => item.ClassId == request.ClassId.Value);
        }

        if (request.Status.HasValue)
        {
            query = request.Status.Value switch
            {
                AssignmentStatus.PastDue => query.Where(item =>
                    item.Status == AssignmentStatus.Published && item.Deadline <= now),
                AssignmentStatus.Published => query.Where(item =>
                    item.Status == AssignmentStatus.Published && item.Deadline > now),
                _ => query.Where(item => item.Status == request.Status.Value)
            };
        }

        var totalCount = await query.CountAsync(cancellationToken);
        var rows = await query
            .OrderBy(item => item.Deadline)
            .Skip((request.PageNumber - 1) * request.PageSize)
            .Take(request.PageSize)
            .Select(item => new { Assignment = item, ClassName = item.Class.Name, SkillName = item.SkillArea.Name })
            .ToListAsync(cancellationToken);
        return new PagedResponse<AssignmentDto>
        {
            Items = rows.Select(row => AssignmentMapping.ToDto(row.Assignment, row.ClassName, row.SkillName, now)).ToList(),
            PageNumber = request.PageNumber,
            PageSize = request.PageSize,
            TotalCount = totalCount
        };
    }
}
