using Helix.Application.Common.Responses;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Classes.Common;
using Helix.Application.Features.Programs.DTOs;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Programs.Queries.GetPrograms;

public class GetProgramsQueryHandler : IRequestHandler<GetProgramsQuery, PagedResponse<ProgramDto>>
{
    private readonly IApplicationDbContext _context;
    private readonly IDateTimeService _clock;
    private readonly ICurrentUserService _currentUser;

    public GetProgramsQueryHandler(
        IApplicationDbContext context,
        IDateTimeService clock,
        ICurrentUserService currentUser)
    {
        _context = context;
        _clock = clock;
        _currentUser = currentUser;
    }

    public async Task<PagedResponse<ProgramDto>> Handle(GetProgramsQuery request, CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(_context, _currentUser, cancellationToken);
        var query = _context.Programs
            .AsNoTracking()
            .AsQueryable();

        // Draft programs are staff-only, whatever status filter the caller passes.
        if (actor.Role is not (UserRole.Admin or UserRole.Coordinator))
        {
            query = query.Where(p => p.Status != ProgramStatus.Draft);
        }

        if (request.Status.HasValue)
        {
            query = query.Where(p => p.Status == request.Status.Value);
        }

        if (!string.IsNullOrWhiteSpace(request.SearchTerm))
        {
            var search = request.SearchTerm.Trim().ToLower();
            query = query.Where(p => p.Name.ToLower().Contains(search) ||
                                     (p.Description != null && p.Description.ToLower().Contains(search)));
        }

        var totalCount = await query.CountAsync(cancellationToken);

        var pageNumber = request.PageNumber > 0 ? request.PageNumber : 1;
        var pageSize = request.PageSize > 0 ? request.PageSize : 20;

        var items = await query
            .OrderByDescending(p => p.CreatedAt)
            .ThenByDescending(p => p.Id)
            .Skip((pageNumber - 1) * pageSize)
            .Take(pageSize)
            .Select(p => new ProgramDto(
                p.Id,
                p.Name,
                p.Description,
                p.Status,
                p.StartDate,
                p.EndDate,
                p.CoordinatorId,
                p.Coordinator != null ? p.Coordinator.FullName : null,
                p.HopeSchoolLink,
                p.Courses.Count,
                p.Courses.Sum(c => c.Classes.Count),
                p.Courses.SelectMany(c => c.Classes).Sum(c => (int)c.Capacity),
                p.Courses.SelectMany(c => c.Classes).Sum(c => c.Enrollments.Count(e => e.Status == EnrollmentStatus.Active)),
                p.Courses.SelectMany(c => c.Classes).Sum(c => c.Sessions.Count(s => s.Status == SessionStatus.Upcoming)),
                p.Status == ProgramStatus.Active || p.Status == ProgramStatus.Draft
                    ? p.Courses.Where(course => course.Status == CourseStatus.Active).SelectMany(course => course.Classes)
                        .Count(c => (c.Status == ClassStatus.Upcoming || c.Status == ClassStatus.InProgress) && (c.MentorId == null || c.Mentor == null || c.Mentor.Role != UserRole.Mentor || c.Mentor.Status != UserStatus.Active))
                    : 0,
                p.Status == ProgramStatus.Active || p.Status == ProgramStatus.Draft
                    ? p.Courses.Where(course => course.Status == CourseStatus.Active).SelectMany(course => course.Classes)
                        .Count(c => (c.Status == ClassStatus.Upcoming || c.Status == ClassStatus.InProgress)
                            && (c.ScheduleSlots == null && string.IsNullOrWhiteSpace(c.SchedulePattern) && !c.Sessions.Any(s => s.Status != SessionStatus.Cancelled)))
                    : 0,
                p.CreatedAt,
                p.UpdatedAt,
                AcademicTimeProgress.NotScheduled
            ))
            .ToListAsync(cancellationToken);

        return new PagedResponse<ProgramDto>
        {
            Items = items.Select(item => item with
            {
                TimeProgress = AcademicPeriodPolicy.Progress(item.StartDate, item.EndDate, _clock.UtcNow)
            }).ToList(),
            PageNumber = pageNumber,
            PageSize = pageSize,
            TotalCount = totalCount
        };
    }
}
