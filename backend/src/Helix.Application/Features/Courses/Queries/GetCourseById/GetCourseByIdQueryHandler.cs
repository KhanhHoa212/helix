using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Sessions;
using Helix.Application.Features.Classes.DTOs;
using Helix.Application.Features.Courses.DTOs;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Courses.Queries.GetCourseById;

public class GetCourseByIdQueryHandler : IRequestHandler<GetCourseByIdQuery, CourseDetailDto>
{
    private const int ClassPreviewLimit = 4;
    private const int ReadinessIssuePreviewLimit = 3;
    private readonly IApplicationDbContext _context;
    private readonly IDateTimeService _clock;
    private readonly ICurrentUserService _currentUser;

    public GetCourseByIdQueryHandler(
        IApplicationDbContext context,
        IDateTimeService clock,
        ICurrentUserService currentUser)
    {
        _context = context;
        _clock = clock;
        _currentUser = currentUser;
    }

    public async Task<CourseDetailDto> Handle(GetCourseByIdQuery request, CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(_context, _currentUser, cancellationToken);
        var isStaff = actor.Role is UserRole.Admin or UserRole.Coordinator;
        var localNow = SessionJoinWindow.LocalNow(_clock.UtcNow);
        var today = DateOnly.FromDateTime(localNow);
        var time = TimeOnly.FromDateTime(localNow);
        var course = await _context.Courses
            .AsNoTracking()
            .Where(course => course.Id == request.Id
                && (isStaff || course.Program.Status != ProgramStatus.Draft))
            .Select(course => new
            {
                course.Id,
                course.ProgramId,
                ProgramName = course.Program.Name,
                ProgramStatus = course.Program.Status,
                ProgramStartDate = course.Program.StartDate,
                ProgramEndDate = course.Program.EndDate,
                course.Name,
                course.Level,
                course.Goal,
                course.Description,
                course.Status,
                course.CreatedAt,
                course.UpdatedAt,
                ClassesCount = course.Classes.Count,
                TotalCapacity = course.Classes.Sum(classEntity => (int)classEntity.Capacity),
                ActiveEnrollmentsCount = course.Classes.Sum(classEntity =>
                    classEntity.Enrollments.Count(enrollment => enrollment.Status == EnrollmentStatus.Active)),
                SessionsCount = course.Classes.Sum(classEntity => classEntity.Sessions.Count),
                UpcomingSessionsCount = course.Classes.Sum(classEntity =>
                    classEntity.Sessions.Count(session => session.Status == SessionStatus.Upcoming)),
                OperationalClassesCount = course.Classes.Count(classEntity =>
                    course.Status == CourseStatus.Active
                    && (course.Program.Status == ProgramStatus.Active || course.Program.Status == ProgramStatus.Draft)
                    && (classEntity.Status == ClassStatus.Upcoming || classEntity.Status == ClassStatus.InProgress)),
                AssignedMentorsCount = course.Classes.Count(classEntity =>
                    course.Status == CourseStatus.Active
                    && (course.Program.Status == ProgramStatus.Active || course.Program.Status == ProgramStatus.Draft)
                    && (classEntity.Status == ClassStatus.Upcoming || classEntity.Status == ClassStatus.InProgress)
                    && (classEntity.Mentor != null && classEntity.Mentor.Role == UserRole.Mentor && classEntity.Mentor.Status == UserStatus.Active)),
                ScheduledClassesCount = course.Classes.Count(classEntity =>
                    course.Status == CourseStatus.Active
                    && (course.Program.Status == ProgramStatus.Active || course.Program.Status == ProgramStatus.Draft)
                    && (classEntity.Status == ClassStatus.Upcoming || classEntity.Status == ClassStatus.InProgress)
                    && (!string.IsNullOrWhiteSpace(classEntity.SchedulePattern) || classEntity.ScheduleSlots != null || classEntity.Sessions.Any(s => s.Status != SessionStatus.Cancelled))),
                ClassesMissingMentorCount = course.Classes.Count(classEntity =>
                    course.Status == CourseStatus.Active
                    && (course.Program.Status == ProgramStatus.Active || course.Program.Status == ProgramStatus.Draft)
                    && (classEntity.Status == ClassStatus.Upcoming || classEntity.Status == ClassStatus.InProgress)
                    && (classEntity.MentorId == null || classEntity.Mentor == null || classEntity.Mentor.Role != UserRole.Mentor || classEntity.Mentor.Status != UserStatus.Active)),
                ClassesMissingScheduleCount = course.Classes.Count(classEntity =>
                    course.Status == CourseStatus.Active
                    && (course.Program.Status == ProgramStatus.Active || course.Program.Status == ProgramStatus.Draft)
                    && (classEntity.Status == ClassStatus.Upcoming || classEntity.Status == ClassStatus.InProgress)
                    && (string.IsNullOrWhiteSpace(classEntity.SchedulePattern)
                    && classEntity.ScheduleSlots == null && !classEntity.Sessions.Any(s => s.Status != SessionStatus.Cancelled)))
            })
            .SingleOrDefaultAsync(cancellationToken);

        if (course == null)
        {
            throw new NotFoundException(nameof(Course), request.Id);
        }

        var rawClasses = await _context.Classes
            .AsNoTracking()
            .Where(classEntity => classEntity.CourseId == request.Id)
            .OrderBy(classEntity => classEntity.Status == ClassStatus.InProgress
                ? 0
                : classEntity.Status == ClassStatus.Upcoming ? 1 : 2)
            .ThenBy(classEntity => classEntity.Name)
            .ThenBy(classEntity => classEntity.Id)
            .Take(ClassPreviewLimit)
            .Select(classEntity => new
            {
                classEntity.Id,
                classEntity.Name,
                classEntity.Capacity,
                classEntity.Status,
                classEntity.MentorId,
                MentorName = classEntity.Mentor != null ? classEntity.Mentor.FullName : null,
                classEntity.StartDate,
                classEntity.EndDate,
                classEntity.SchedulePattern,
                classEntity.ScheduleSlots,
                ActiveEnrollmentsCount = classEntity.Enrollments.Count(
                    enrollment => enrollment.Status == EnrollmentStatus.Active),
                SessionsCount = classEntity.Sessions.Count,
                UpcomingSessionsCount = classEntity.Sessions.Count(
                    session => session.Status == SessionStatus.Upcoming),
                NextSessionDate = classEntity.Sessions
                    .Where(session => session.Status == SessionStatus.Upcoming
                        && (session.SessionDate > today || (session.SessionDate == today && session.StartTime >= time)))
                    .OrderBy(session => session.SessionDate)
                    .ThenBy(session => session.StartTime)
                    .Select(session => (DateOnly?)session.SessionDate)
                    .FirstOrDefault(),
                NextSessionStartTime = classEntity.Sessions
                    .Where(session => session.Status == SessionStatus.Upcoming
                        && (session.SessionDate > today || (session.SessionDate == today && session.StartTime >= time)))
                    .OrderBy(session => session.SessionDate)
                    .ThenBy(session => session.StartTime)
                    .Select(session => (TimeOnly?)session.StartTime)
                    .FirstOrDefault()
            })
            .ToListAsync(cancellationToken);

        var classes = rawClasses.Select(classEntity => new ClassSummaryDto(
            classEntity.Id,
            classEntity.Name,
            classEntity.Capacity,
            classEntity.Status,
            classEntity.MentorId,
            classEntity.MentorName,
            classEntity.StartDate,
            classEntity.EndDate,
            classEntity.SchedulePattern,
            classEntity.ScheduleSlots?
                .Select(slot => new ClassScheduleSlotDto(
                    slot.DayOfWeek,
                    slot.StartTime,
                    slot.EndTime))
                .ToList(),
            classEntity.ActiveEnrollmentsCount,
            classEntity.SessionsCount,
            classEntity.UpcomingSessionsCount,
            classEntity.NextSessionDate,
            classEntity.NextSessionStartTime
        )).ToList();

        var readinessIssues = await _context.Classes
            .AsNoTracking()
            .Where(classEntity => classEntity.CourseId == request.Id
                && course.Status == CourseStatus.Active
                && (course.ProgramStatus == ProgramStatus.Active || course.ProgramStatus == ProgramStatus.Draft)
                && (classEntity.Status == ClassStatus.Upcoming || classEntity.Status == ClassStatus.InProgress)
                && ((classEntity.MentorId == null || classEntity.Mentor == null || classEntity.Mentor.Role != UserRole.Mentor || classEntity.Mentor.Status != UserStatus.Active)
                    || ((string.IsNullOrWhiteSpace(classEntity.SchedulePattern) && classEntity.ScheduleSlots == null && !classEntity.Sessions.Any(s => s.Status != SessionStatus.Cancelled)))))
            .OrderBy(classEntity => classEntity.Status == ClassStatus.InProgress ? 0 : 1)
            .ThenBy(classEntity => classEntity.Name)
            .ThenBy(classEntity => classEntity.Id)
            .Take(ReadinessIssuePreviewLimit)
            .Select(classEntity => new CourseReadinessIssueDto(
                classEntity.Id,
                classEntity.Name,
                (classEntity.MentorId == null || classEntity.Mentor == null || classEntity.Mentor.Role != UserRole.Mentor || classEntity.Mentor.Status != UserStatus.Active),
                (string.IsNullOrWhiteSpace(classEntity.SchedulePattern) && classEntity.ScheduleSlots == null && !classEntity.Sessions.Any(s => s.Status != SessionStatus.Cancelled))))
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
            course.ClassesCount,
            course.TotalCapacity,
            course.ActiveEnrollmentsCount,
            course.SessionsCount,
            course.UpcomingSessionsCount,
            course.OperationalClassesCount,
            course.AssignedMentorsCount,
            course.ScheduledClassesCount,
            course.ClassesMissingMentorCount,
            course.ClassesMissingScheduleCount,
            classes,
            readinessIssues,
            course.ProgramStatus,
            course.ProgramStartDate,
            course.ProgramEndDate
        );
    }
}
