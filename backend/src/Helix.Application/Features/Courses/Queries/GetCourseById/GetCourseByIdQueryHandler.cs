using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.Courses.DTOs;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Courses.Queries.GetCourseById;

public class GetCourseByIdQueryHandler : IRequestHandler<GetCourseByIdQuery, CourseDetailDto>
{
    private readonly IApplicationDbContext _context;

    public GetCourseByIdQueryHandler(IApplicationDbContext context)
    {
        _context = context;
    }

    public async Task<CourseDetailDto> Handle(GetCourseByIdQuery request, CancellationToken cancellationToken)
    {
        var course = await _context.Courses
            .AsNoTracking()
            .Include(c => c.Program)
            .Include(c => c.Classes)
                .ThenInclude(cl => cl.Mentor)
            .Include(c => c.Classes)
                .ThenInclude(cl => cl.Enrollments)
            .FirstOrDefaultAsync(c => c.Id == request.Id, cancellationToken);

        if (course == null)
        {
            throw new NotFoundException(nameof(Course), request.Id);
        }

        var classes = course.Classes
            .Select(cl => new ClassSummaryDto(
                cl.Id,
                cl.Name,
                cl.Capacity,
                cl.Status,
                cl.MentorId,
                cl.Mentor?.FullName,
                cl.StartDate,
                cl.EndDate,
                cl.SchedulePattern,
                cl.Enrollments.Count(e => e.Status == EnrollmentStatus.Active)
            ))
            .ToList();

        return new CourseDetailDto(
            course.Id,
            course.ProgramId,
            course.Program.Name,
            course.Name,
            course.Level,
            course.Goal,
            course.Description,
            course.Status,
            course.CreatedAt,
            course.UpdatedAt,
            classes
        );
    }
}
