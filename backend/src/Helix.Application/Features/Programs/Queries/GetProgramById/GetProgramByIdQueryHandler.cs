using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Sessions;
using Helix.Application.Features.Programs.DTOs;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Programs.Queries.GetProgramById;

public class GetProgramByIdQueryHandler : IRequestHandler<GetProgramByIdQuery, ProgramDetailDto>
{
    private readonly IApplicationDbContext _context;
    private readonly IDateTimeService _clock;

    public GetProgramByIdQueryHandler(IApplicationDbContext context, IDateTimeService clock)
    {
        _context = context;
        _clock = clock;
    }

    public async Task<ProgramDetailDto> Handle(GetProgramByIdQuery request, CancellationToken cancellationToken)
    {
        var localNow = SessionJoinWindow.LocalNow(_clock.UtcNow);
        var today = DateOnly.FromDateTime(localNow);
        var time = TimeOnly.FromDateTime(localNow);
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
            .ThenBy(course => course.Id)
            .Select(course => new
            {
                course.Id,
                course.Name,
                course.Level,
                course.Status,
                course.Goal,
                ClassesCount = course.Classes.Count,
                TotalCapacity = course.Classes.Sum(c => (int)c.Capacity),
                ActiveEnrollmentsCount = course.Classes.Sum(c => c.Enrollments.Count(e => e.Status == EnrollmentStatus.Active)),
                SessionsCount = course.Classes.Sum(c => c.Sessions.Count),
                UpcomingSessionsCount = course.Classes.Sum(c => c.Sessions.Count(s => s.Status == SessionStatus.Upcoming)),
                ClassesMissingMentorCount = course.Classes.Count(c =>
                    (program.Status == ProgramStatus.Active || program.Status == ProgramStatus.Draft)
                    && course.Status == CourseStatus.Active
                    &&
                    (c.Status == ClassStatus.Upcoming || c.Status == ClassStatus.InProgress)
                    && c.MentorId == null),
                ClassesMissingScheduleCount = course.Classes.Count(c =>
                    (program.Status == ProgramStatus.Active || program.Status == ProgramStatus.Draft)
                    && course.Status == CourseStatus.Active
                    &&
                    (c.Status == ClassStatus.Upcoming || c.Status == ClassStatus.InProgress)
                    && string.IsNullOrWhiteSpace(c.SchedulePattern)
                    && c.ScheduleSlots == null),
                NextSession = course.Classes
                    .SelectMany(c => c.Sessions)
                    .Where(s => s.Status == SessionStatus.Upcoming
                        && (s.SessionDate > today || (s.SessionDate == today && s.StartTime >= time)))
                    .OrderBy(s => s.SessionDate).ThenBy(s => s.StartTime)
                    .FirstOrDefault(),
                ReadinessIssues = course.Classes
                    .Where(c =>
                        (program.Status == ProgramStatus.Active || program.Status == ProgramStatus.Draft)
                        && course.Status == CourseStatus.Active
                        &&
                        (c.Status == ClassStatus.Upcoming || c.Status == ClassStatus.InProgress)
                        && (c.MentorId == null
                            || (string.IsNullOrWhiteSpace(c.SchedulePattern) && c.ScheduleSlots == null)))
                    .OrderBy(c => c.Name)
                    .Select(c => new
                    {
                        c.Id,
                        c.Name,
                        MissingMentor = c.MentorId == null,
                        MissingSchedule = string.IsNullOrWhiteSpace(c.SchedulePattern) && c.ScheduleSlots == null
                    })
                    .ToList()
            })
            .ToListAsync(cancellationToken);

        var coursesDtos = courses.Select(course => new CourseSummaryDto(
            course.Id,
            course.Name,
            course.Level,
            course.Status,
            course.Goal,
            course.ClassesCount,
            course.TotalCapacity,
            course.ActiveEnrollmentsCount,
            course.SessionsCount,
            course.UpcomingSessionsCount,
            course.ClassesMissingMentorCount,
            course.ClassesMissingScheduleCount,
            course.NextSession?.SessionDate,
            course.NextSession?.StartTime
        )).ToList();

        var classesCount = coursesDtos.Sum(course => course.ClassesCount);
        var totalCapacity = coursesDtos.Sum(course => course.TotalCapacity);
        var activeEnrollmentsCount = coursesDtos.Sum(course => course.ActiveEnrollmentsCount);
        var sessionsCount = coursesDtos.Sum(course => course.SessionsCount);
        var upcomingSessionsCount = coursesDtos.Sum(course => course.UpcomingSessionsCount);
        var classesMissingMentorCount = coursesDtos.Sum(course => course.ClassesMissingMentorCount);
        var classesMissingScheduleCount = coursesDtos.Sum(course => course.ClassesMissingScheduleCount);

        var nextSession = courses
            .Where(c => c.NextSession != null)
            .Select(c => c.NextSession!)
            .OrderBy(s => s.SessionDate).ThenBy(s => s.StartTime)
            .FirstOrDefault();

        var readinessIssues = courses
            .SelectMany(course => course.ReadinessIssues.Select(issue => new ProgramReadinessIssueDto(
                issue.Id,
                issue.Name,
                course.Id,
                course.Name,
                issue.MissingMentor,
                issue.MissingSchedule
            )))
            .OrderBy(issue => issue.CourseName)
            .ThenBy(issue => issue.ClassName)
            .ToList();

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
            totalCapacity,
            activeEnrollmentsCount,
            sessionsCount,
            upcomingSessionsCount,
            classesMissingMentorCount,
            classesMissingScheduleCount,
            nextSession?.SessionDate,
            nextSession?.StartTime,
            coursesDtos,
            readinessIssues
        );
    }
}
