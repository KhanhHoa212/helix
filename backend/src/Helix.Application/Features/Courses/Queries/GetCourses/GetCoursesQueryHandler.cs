using Helix.Application.Common.Responses;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.Courses.DTOs;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Courses.Queries.GetCourses;

public class GetCoursesQueryHandler : IRequestHandler<GetCoursesQuery, PagedResponse<CourseDto>>
{
    private readonly IApplicationDbContext _context;

    public GetCoursesQueryHandler(IApplicationDbContext context)
    {
        _context = context;
    }

    public async Task<PagedResponse<CourseDto>> Handle(GetCoursesQuery request, CancellationToken cancellationToken)
    {
        var query = _context.Courses
            .AsNoTracking()
            .AsQueryable();

        if (request.ProgramId.HasValue)
        {
            query = query.Where(c => c.ProgramId == request.ProgramId.Value);
        }

        if (request.Level.HasValue)
        {
            query = query.Where(c => c.Level == request.Level.Value);
        }

        if (request.Status.HasValue)
        {
            query = query.Where(c => c.Status == request.Status.Value);
        }

        if (!string.IsNullOrWhiteSpace(request.SearchTerm))
        {
            var search = request.SearchTerm.Trim().ToLower();
            query = query.Where(c => c.Name.ToLower().Contains(search) ||
                                     (c.Goal != null && c.Goal.ToLower().Contains(search)) ||
                                     (c.Description != null && c.Description.ToLower().Contains(search)));
        }

        var totalCount = await query.CountAsync(cancellationToken);

        var pageNumber = request.PageNumber > 0 ? request.PageNumber : 1;
        var pageSize = request.PageSize > 0 ? request.PageSize : 20;

        var items = await query
            .OrderByDescending(c => c.CreatedAt)
            .Skip((pageNumber - 1) * pageSize)
            .Take(pageSize)
            .Select(c => new CourseDto(
                c.Id,
                c.ProgramId,
                c.Program.Name,
                c.Name,
                c.Level,
                c.Goal,
                c.Description,
                c.Status,
                c.Classes.Count,
                c.CreatedAt,
                c.UpdatedAt,
                c.Classes.Sum(classItem => (int)classItem.Capacity),
                c.Classes.Sum(classItem => classItem.Enrollments.Count(e => e.Status == EnrollmentStatus.Active)),
                c.Classes.Sum(classItem => classItem.Sessions.Count),
                c.Classes.Sum(classItem => classItem.Sessions.Count(s => s.Status == SessionStatus.Upcoming)),
                c.Classes.Count(classItem =>
                    (classItem.Status == ClassStatus.Upcoming || classItem.Status == ClassStatus.InProgress)
                    && classItem.MentorId == null),
                c.Classes.Count(classItem =>
                    (classItem.Status == ClassStatus.Upcoming || classItem.Status == ClassStatus.InProgress)
                    && classItem.SchedulePattern == null
                    && classItem.ScheduleSlots == null),
                c.Classes
                    .SelectMany(classItem => classItem.Sessions)
                    .Where(s => s.Status == SessionStatus.Upcoming)
                    .OrderBy(s => s.SessionDate)
                    .ThenBy(s => s.StartTime)
                    .Select(s => (DateOnly?)s.SessionDate)
                    .FirstOrDefault(),
                c.Classes
                    .SelectMany(classItem => classItem.Sessions)
                    .Where(s => s.Status == SessionStatus.Upcoming)
                    .OrderBy(s => s.SessionDate)
                    .ThenBy(s => s.StartTime)
                    .Select(s => (TimeOnly?)s.StartTime)
                    .FirstOrDefault(),
                c.Classes.Count(classItem =>
                    classItem.Status == ClassStatus.Upcoming || classItem.Status == ClassStatus.InProgress)
            ))
            .ToListAsync(cancellationToken);

        return new PagedResponse<CourseDto>
        {
            Items = items,
            PageNumber = pageNumber,
            PageSize = pageSize,
            TotalCount = totalCount
        };
    }
}
