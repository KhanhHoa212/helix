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
            .Where(course => course.Id == request.Id)
            .Select(course => new
            {
                course.Id,
                course.ProgramId,
                ProgramName = course.Program.Name,
                course.Name,
                course.Level,
                course.Goal,
                course.Description,
                course.Status,
                course.CreatedAt,
                course.UpdatedAt
            })
            .SingleOrDefaultAsync(cancellationToken);

        if (course == null)
        {
            throw new NotFoundException(nameof(Course), request.Id);
        }

        var classes = await _context.Classes
            .AsNoTracking()
            .Where(classEntity => classEntity.CourseId == request.Id)
            .OrderBy(classEntity => classEntity.Name)
            .Select(classEntity => new ClassSummaryDto(
                classEntity.Id,
                classEntity.Name,
                classEntity.Capacity,
                classEntity.Status,
                classEntity.MentorId,
                classEntity.Mentor != null ? classEntity.Mentor.FullName : null,
                classEntity.StartDate,
                classEntity.EndDate,
                classEntity.SchedulePattern,
                classEntity.Enrollments.Count(
                    enrollment => enrollment.Status == EnrollmentStatus.Active),
                classEntity.Sessions.Count,
                classEntity.Sessions.Count(
                    session => session.Status == SessionStatus.Upcoming),
                classEntity.Sessions
                    .Where(session => session.Status == SessionStatus.Upcoming)
                    .OrderBy(session => session.SessionDate)
                    .ThenBy(session => session.StartTime)
                    .Select(session => (DateOnly?)session.SessionDate)
                    .FirstOrDefault(),
                classEntity.Sessions
                    .Where(session => session.Status == SessionStatus.Upcoming)
                    .OrderBy(session => session.SessionDate)
                    .ThenBy(session => session.StartTime)
                    .Select(session => (TimeOnly?)session.StartTime)
                    .FirstOrDefault()
            ))
            .ToListAsync(cancellationToken);

        return new CourseDetailDto(
            course.Id,
            course.ProgramId,
            course.ProgramName,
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
