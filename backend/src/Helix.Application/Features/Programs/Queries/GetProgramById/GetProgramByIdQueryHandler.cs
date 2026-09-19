using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.Programs.DTOs;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Programs.Queries.GetProgramById;

public class GetProgramByIdQueryHandler : IRequestHandler<GetProgramByIdQuery, ProgramDetailDto>
{
    private readonly IApplicationDbContext _context;

    public GetProgramByIdQueryHandler(IApplicationDbContext context)
    {
        _context = context;
    }

    public async Task<ProgramDetailDto> Handle(GetProgramByIdQuery request, CancellationToken cancellationToken)
    {
        var program = await _context.Programs
            .AsNoTracking()
            .Where(program => program.Id == request.Id)
            .Select(program => new
            {
                program.Id,
                program.Name,
                program.Description,
                program.Status,
                program.StartDate,
                program.EndDate,
                program.CoordinatorId,
                CoordinatorName = program.Coordinator != null
                    ? program.Coordinator.FullName
                    : null,
                program.HopeSchoolLink,
                program.CreatedAt,
                program.UpdatedAt
            })
            .SingleOrDefaultAsync(cancellationToken);

        if (program == null)
        {
            throw new NotFoundException(nameof(Domain.Entities.Program), request.Id);
        }

        var courses = await _context.Courses
            .AsNoTracking()
            .Where(course => course.ProgramId == request.Id)
            .OrderBy(course => course.Name)
            .Select(course => new CourseSummaryDto(
                course.Id,
                course.Name,
                course.Level,
                course.Status,
                course.Goal,
                course.Classes.Count,
                course.Classes.Sum(classEntity => classEntity.Enrollments.Count(
                    enrollment => enrollment.Status == EnrollmentStatus.Active)),
                course.Classes.Sum(classEntity => classEntity.Sessions.Count),
                course.Classes.Sum(classEntity => classEntity.Sessions.Count(
                    session => session.Status == SessionStatus.Upcoming))
            ))
            .ToListAsync(cancellationToken);

        var classesCount = courses.Sum(course => course.ClassesCount);
        var activeEnrollmentsCount = courses.Sum(course => course.ActiveEnrollmentsCount);
        var sessionsCount = courses.Sum(course => course.SessionsCount);
        var upcomingSessionsCount = courses.Sum(course => course.UpcomingSessionsCount);

        return new ProgramDetailDto(
            program.Id,
            program.Name,
            program.Description,
            program.Status,
            program.StartDate,
            program.EndDate,
            program.CoordinatorId,
            program.CoordinatorName,
            program.HopeSchoolLink,
            program.CreatedAt,
            program.UpdatedAt,
            classesCount,
            activeEnrollmentsCount,
            sessionsCount,
            upcomingSessionsCount,
            courses
        );
    }
}
