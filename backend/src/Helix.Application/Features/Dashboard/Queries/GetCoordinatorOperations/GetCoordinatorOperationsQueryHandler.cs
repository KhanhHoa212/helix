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
        var total = await classes.CountAsync(ct);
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
        var mentorClasses = classes.Where(c => c.MentorId != null)
            .GroupBy(c => new { c.MentorId, c.Mentor!.FullName })
            .Select(g => new { MentorId = g.Key.MentorId!.Value, Name = g.Key.FullName, Classes = g.Count() });
        var mentorSeats = seats.Where(e => e.Class.MentorId != null).GroupBy(e => e.Class.MentorId)
            .Select(g => new { MentorId = g.Key!.Value, Seats = g.Count() });
        // Seats are fetched for the top five only and joined in memory: a left join onto a grouped
        // subquery makes the provider read NULL into a non-nullable count for mentors with no seats.
        var topMentors = await mentorClasses.OrderByDescending(m => m.Classes).ThenBy(m => m.MentorId).Take(5).ToListAsync(ct);
        var topIds = topMentors.Select(m => m.MentorId).ToList();
        var seatsByMentor = await mentorSeats.Where(s => topIds.Contains(s.MentorId)).ToDictionaryAsync(s => s.MentorId, s => s.Seats, ct);
        var mentors = topMentors
            .Select(m => new MentorTeachingLoadDto(m.MentorId, m.Name, m.Classes, seatsByMentor.GetValueOrDefault(m.MentorId)))
            .ToList();
        return new CoordinatorOperationsDto(clock.UtcNow, total,
            await classes.CountAsync(c => c.Status == ClassStatus.InProgress, ct),
            await scoped.CountAsync(c => (c.Status == ClassStatus.Upcoming || c.Status == ClassStatus.InProgress)
                && c.Course.Status == CourseStatus.Active && c.Course.Program.Status == ProgramStatus.Draft, ct),
            await seats.CountAsync(ct), await seats.Select(e => e.StudentId).Distinct().CountAsync(ct),
            await classes.SumAsync(c => (int)c.Capacity, ct),
            await classes.CountAsync(c => c.MentorId != null, ct),
            await classes.CountAsync(c => c.ScheduleSlots != null || !string.IsNullOrWhiteSpace(c.SchedulePattern), ct),
            await classes.CountAsync(c => c.StartDate == null || c.EndDate == null, ct),
            await classes.CountAsync(c => !c.Sessions.Any(s => s.Status != SessionStatus.Cancelled), ct),
            await sessions.CountAsync(s => s.Status == SessionStatus.Upcoming, ct),
            await sessions.CountAsync(s => s.Status == SessionStatus.Done, ct),
            await sessions.CountAsync(s => s.Status == SessionStatus.Cancelled, ct),
            new PagedResponse<ClassOperationDto> { Items = rows, PageNumber = request.PageNumber,
                PageSize = request.PageSize, TotalCount = total }, mentors);
    }
}
