using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Classes.Common;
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
    private readonly ICurrentUserService _currentUser;

    public GetProgramByIdQueryHandler(
        IApplicationDbContext context,
        IDateTimeService clock,
        ICurrentUserService currentUser)
    {
        _context = context;
        _clock = clock;
        _currentUser = currentUser;
    }

    public async Task<ProgramDetailDto> Handle(GetProgramByIdQuery request, CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(_context, _currentUser, cancellationToken);
        var isStaff = actor.Role is UserRole.Admin or UserRole.Coordinator;
        var localNow = SessionJoinWindow.LocalNow(_clock.UtcNow);
        var today = DateOnly.FromDateTime(localNow);
        var time = TimeOnly.FromDateTime(localNow);
        var scopedCourses = _context.Courses.AsNoTracking().Where(course => course.ProgramId == request.Id);
        var scopedClasses = scopedCourses.SelectMany(course => course.Classes);
        var program = await _context.Programs
            .AsNoTracking()
            .Where(program => program.Id == request.Id
                && (isStaff || program.Status != ProgramStatus.Draft))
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
                program.UpdatedAt,
                CoursesCount = scopedCourses.Count(),
                ClassesCount = scopedClasses.Count(),
                TotalCapacity = scopedClasses.Sum(c => (int)c.Capacity),
                ActiveEnrollmentsCount = scopedClasses.Sum(c => c.Enrollments.Count(e => e.Status == EnrollmentStatus.Active)),
                SessionsCount = scopedClasses.Sum(c => c.Sessions.Count),
                UpcomingSessionsCount = scopedClasses.Sum(c => c.Sessions.Count(s => s.Status == SessionStatus.Upcoming)),
                ClassesMissingMentorCount = scopedClasses.Count(c =>
                    (program.Status == ProgramStatus.Active || program.Status == ProgramStatus.Draft) && c.Course.Status == CourseStatus.Active
                    && (c.Status == ClassStatus.Upcoming || c.Status == ClassStatus.InProgress) && (c.MentorId == null || c.Mentor == null || c.Mentor.Role != UserRole.Mentor || c.Mentor.Status != UserStatus.Active)),
                ClassesMissingScheduleCount = scopedClasses.Count(c =>
                    (program.Status == ProgramStatus.Active || program.Status == ProgramStatus.Draft) && c.Course.Status == CourseStatus.Active
                    && (c.Status == ClassStatus.Upcoming || c.Status == ClassStatus.InProgress)
                    && (c.ScheduleSlots == null && string.IsNullOrWhiteSpace(c.SchedulePattern) && !c.Sessions.Any(s => s.Status != SessionStatus.Cancelled)))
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
            .Take(5)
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
                    && (c.MentorId == null || c.Mentor == null || c.Mentor.Role != UserRole.Mentor || c.Mentor.Status != UserStatus.Active)),
                ClassesMissingScheduleCount = course.Classes.Count(c =>
                    (program.Status == ProgramStatus.Active || program.Status == ProgramStatus.Draft)
                    && course.Status == CourseStatus.Active
                    &&
                    (c.Status == ClassStatus.Upcoming || c.Status == ClassStatus.InProgress)
                    && (string.IsNullOrWhiteSpace(c.SchedulePattern)
                    && c.ScheduleSlots == null && !c.Sessions.Any(s => s.Status != SessionStatus.Cancelled))),
                NextSession = course.Classes
                    .SelectMany(c => c.Sessions)
                    .Where(s => s.Status == SessionStatus.Upcoming
                        && (s.SessionDate > today || (s.SessionDate == today && s.StartTime >= time)))
                    .OrderBy(s => s.SessionDate).ThenBy(s => s.StartTime)
                    .FirstOrDefault()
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

        // Preview limits must never become the program-wide totals.
        var classesCount = program.ClassesCount;
        var totalCapacity = program.TotalCapacity;
        var activeEnrollmentsCount = program.ActiveEnrollmentsCount;
        var sessionsCount = program.SessionsCount;
        var upcomingSessionsCount = program.UpcomingSessionsCount;
        var classesMissingMentorCount = program.ClassesMissingMentorCount;
        var classesMissingScheduleCount = program.ClassesMissingScheduleCount;
        var nextSession = await scopedClasses.SelectMany(c => c.Sessions)
            .Where(session => session.Status == SessionStatus.Upcoming
                && (session.SessionDate > today || session.SessionDate == today && session.StartTime >= time))
            .OrderBy(session => session.SessionDate).ThenBy(session => session.StartTime).ThenBy(session => session.Id)
            .Select(session => new { session.SessionDate, session.StartTime }).FirstOrDefaultAsync(cancellationToken);
        var readinessIssues = await scopedClasses
            .Where(c => (program.Status == ProgramStatus.Active || program.Status == ProgramStatus.Draft)
                && c.Course.Status == CourseStatus.Active
                && (c.Status == ClassStatus.Upcoming || c.Status == ClassStatus.InProgress)
                && ((c.MentorId == null || c.Mentor == null || c.Mentor.Role != UserRole.Mentor || c.Mentor.Status != UserStatus.Active) || (c.ScheduleSlots == null && string.IsNullOrWhiteSpace(c.SchedulePattern) && !c.Sessions.Any(s => s.Status != SessionStatus.Cancelled))))
            .OrderBy(c => c.Course.Name).ThenBy(c => c.Name).ThenBy(c => c.Id).Take(3)
            .Select(c => new ProgramReadinessIssueDto(c.Id, c.Name, c.CourseId, c.Course.Name,
                (c.MentorId == null || c.Mentor == null || c.Mentor.Role != UserRole.Mentor || c.Mentor.Status != UserStatus.Active), (c.ScheduleSlots == null && string.IsNullOrWhiteSpace(c.SchedulePattern) && !c.Sessions.Any(s => s.Status != SessionStatus.Cancelled))))
            .ToListAsync(cancellationToken);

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
            readinessIssues,
            AcademicPeriodPolicy.Progress(program.StartDate, program.EndDate, _clock.UtcNow),
            program.CoursesCount
        );
    }
}
