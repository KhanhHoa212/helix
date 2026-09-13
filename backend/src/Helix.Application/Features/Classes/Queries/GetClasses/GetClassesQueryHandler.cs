using Helix.Application.Common.Responses;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.Classes.DTOs;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Classes.Queries.GetClasses;

public class GetClassesQueryHandler : IRequestHandler<GetClassesQuery, PagedResponse<ClassDto>>
{
    private readonly IApplicationDbContext _context;

    public GetClassesQueryHandler(IApplicationDbContext context)
    {
        _context = context;
    }

    public async Task<PagedResponse<ClassDto>> Handle(GetClassesQuery request, CancellationToken cancellationToken)
    {
        var query = _context.Classes
            .AsNoTracking()
            .AsQueryable();

        if (request.CourseId.HasValue)
        {
            query = query.Where(c => c.CourseId == request.CourseId.Value);
        }

        if (request.ProgramId.HasValue)
        {
            query = query.Where(c => c.Course.ProgramId == request.ProgramId.Value);
        }

        if (request.MentorId.HasValue)
        {
            query = query.Where(c => c.MentorId == request.MentorId.Value);
        }

        if (request.Status.HasValue)
        {
            query = query.Where(c => c.Status == request.Status.Value);
        }

        if (!string.IsNullOrWhiteSpace(request.SearchTerm))
        {
            var search = request.SearchTerm.Trim().ToLower();
            query = query.Where(c => c.Name.ToLower().Contains(search) ||
                                     c.Course.Name.ToLower().Contains(search) ||
                                     (c.Mentor != null && c.Mentor.FullName.ToLower().Contains(search)));
        }

        var totalCount = await query.CountAsync(cancellationToken);

        var pageNumber = request.PageNumber > 0 ? request.PageNumber : 1;
        var pageSize = request.PageSize > 0 ? request.PageSize : 20;

        var items = await query
            .OrderByDescending(c => c.CreatedAt)
            .Skip((pageNumber - 1) * pageSize)
            .Take(pageSize)
            .Select(c => new ClassDto(
                c.Id,
                c.CourseId,
                c.Course.Name,
                c.Course.ProgramId,
                c.Course.Program.Name,
                c.Name,
                c.Capacity,
                c.Status,
                c.MentorId,
                c.Mentor != null ? c.Mentor.FullName : null,
                c.StartDate,
                c.EndDate,
                c.SchedulePattern,
                c.Enrollments.Count(e => e.Status == EnrollmentStatus.Active),
                c.Sessions.Count,
                c.CreatedAt,
                c.UpdatedAt
            ))
            .ToListAsync(cancellationToken);

        return new PagedResponse<ClassDto>
        {
            Items = items,
            PageNumber = pageNumber,
            PageSize = pageSize,
            TotalCount = totalCount
        };
    }
}
