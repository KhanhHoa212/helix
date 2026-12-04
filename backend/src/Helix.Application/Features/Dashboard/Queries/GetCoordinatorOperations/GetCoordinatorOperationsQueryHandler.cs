using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Responses;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Dashboard.DTOs;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Dashboard.Queries.GetCoordinatorOperations;

public class GetCoordinatorOperationsQueryHandler(IApplicationDbContext context,
    ICurrentUserService currentUser, IDateTimeService clock)
    : IRequestHandler<GetCoordinatorOperationsQuery, CoordinatorOperationsDto>
{
    public async Task<CoordinatorOperationsDto> Handle(GetCoordinatorOperationsQuery request, CancellationToken ct)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(context, currentUser, ct);
        if (actor.Role != UserRole.Coordinator)
            throw new ForbiddenAccessException("Only coordinators can view monitoring.");

        var scoped = MonitoringQueries.Classes(context, request);
        var classes = MonitoringQueries.Operational(scoped);
        // Collapse operational and preparation summary aggregates into a single database round trip.
        var summary = await scoped
            .Where(c => (c.Status == ClassStatus.Upcoming || c.Status == ClassStatus.InProgress)
                && c.Course.Status == CourseStatus.Active
                && (c.Course.Program.Status == ProgramStatus.Active || c.Course.Program.Status == ProgramStatus.Draft))
            .Select(c => new
            {
                IsOperational = c.Course.Program.Status == ProgramStatus.Active,
                IsInProgress = c.Course.Program.Status == ProgramStatus.Active && c.Status == ClassStatus.InProgress,
                IsPreparation = c.Course.Program.Status == ProgramStatus.Draft,
                Capacity = c.Course.Program.Status == ProgramStatus.Active ? (int)c.Capacity : 0,
                HasMentor = c.Course.Program.Status == ProgramStatus.Active && c.MentorId != null,
                HasSchedule = c.Course.Program.Status == ProgramStatus.Active
                    && (c.ScheduleSlots != null || !string.IsNullOrWhiteSpace(c.SchedulePattern)),
                MissingPeriod = c.Course.Program.Status == ProgramStatus.Active
                    && (c.StartDate == null || c.EndDate == null),
                WithoutSessions = c.Course.Program.Status == ProgramStatus.Active
                    && !c.Sessions.Any(s => s.Status != SessionStatus.Cancelled),
            })
            .GroupBy(_ => 1)
            .Select(g => new
            {
                Total = g.Count(x => x.IsOperational),
                InProgress = g.Count(x => x.IsInProgress),
                Preparation = g.Count(x => x.IsPreparation),
                Capacity = g.Sum(x => x.Capacity),
                WithMentor = g.Count(x => x.HasMentor),
                WithSchedule = g.Count(x => x.HasSchedule),
                MissingPeriod = g.Count(x => x.MissingPeriod),
                WithoutSessions = g.Count(x => x.WithoutSessions),
            })
            .FirstOrDefaultAsync(ct);

        var total = summary?.Total ?? 0;
        var preparation = summary?.Preparation ?? 0;
        if (total == 0)
        {
            return new CoordinatorOperationsDto(clock.UtcNow, 0, 0, preparation, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
                new PagedResponse<ClassOperationDto>
                {
                    Items = [],
                    PageNumber = request.PageNumber,
                    PageSize = request.PageSize,
                    TotalCount = 0,
                }, []);
        }

        var ids = classes.Select(c => c.Id);
        var seats = context.Enrollments.AsNoTracking().Where(e => ids.Contains(e.ClassId) && e.Status == EnrollmentStatus.Active);
        var sessions = context.Sessions.AsNoTracking().Where(s => ids.Contains(s.ClassId));

        var rows = await classes.OrderBy(c => c.Name).ThenBy(c => c.Id)
            .Skip((request.PageNumber - 1) * request.PageSize).Take(request.PageSize)
            .Select(c => new ClassOperationDto(c.Id, c.Name, c.CourseId, c.Course.Name,
                c.Course.ProgramId, c.Course.Program.Name, c.Status,
                c.Enrollments.Count(e => e.Status == EnrollmentStatus.Active), c.Capacity,
                c.Mentor == null ? null : c.Mentor.FullName, c.MentorId == null,
                c.ScheduleSlots == null && string.IsNullOrWhiteSpace(c.SchedulePattern),
                c.StartDate == null || c.EndDate == null, c.Sessions.Count,
                c.Sessions.Count(s => s.Status == SessionStatus.Upcoming)))
            .ToListAsync(ct);

        // Explicitly bounded ranking, not an unbounded mentor directory or availability estimate.
        // Active seats per class are projected before grouping so each class row has a non-nullable count (no NULL left-join issue).
        var mentors = (summary?.WithMentor ?? 0) == 0 ? [] : await classes
            .Where(c => c.MentorId != null)
            .Select(c => new
            {
                MentorId = c.MentorId!.Value,
                Name = c.Mentor!.FullName,
                ActiveSeats = c.Enrollments.Count(e => e.Status == EnrollmentStatus.Active),
            })
            .GroupBy(c => new { c.MentorId, c.Name })
            .Select(g => new
            {
                g.Key.MentorId,
                g.Key.Name,
                Classes = g.Count(),
                Seats = g.Sum(x => x.ActiveSeats),
            })
            .OrderByDescending(m => m.Classes).ThenBy(m => m.MentorId)
            .Take(5)
            .Select(m => new MentorTeachingLoadDto(m.MentorId, m.Name, m.Classes, m.Seats))
            .ToListAsync(ct);

        // One grouped query gives both total active seats and unique students.
        var seatsPerStudent = await seats
            .GroupBy(e => e.StudentId)
            .Select(g => g.Count())
            .ToListAsync(ct);
        var enrollmentSeats = seatsPerStudent.Sum();
        var uniqueStudents = seatsPerStudent.Count;

        // One grouped query gives upcoming, done and cancelled session counts.
        var sessionsByStatus = await sessions
            .GroupBy(s => s.Status)
            .Select(g => new { Status = g.Key, Count = g.Count() })
            .ToDictionaryAsync(x => x.Status, x => x.Count, ct);

        return new CoordinatorOperationsDto(clock.UtcNow, total,
            summary!.InProgress,
            preparation,
            enrollmentSeats, uniqueStudents,
            summary.Capacity,
            summary.WithMentor,
            summary.WithSchedule,
            summary.MissingPeriod,
            summary.WithoutSessions,
            sessionsByStatus.GetValueOrDefault(SessionStatus.Upcoming),
            sessionsByStatus.GetValueOrDefault(SessionStatus.Done),
            sessionsByStatus.GetValueOrDefault(SessionStatus.Cancelled),
            new PagedResponse<ClassOperationDto>
            {
                Items = rows,
                PageNumber = request.PageNumber,
                PageSize = request.PageSize,
                TotalCount = total,
            }, mentors);
    }
}
