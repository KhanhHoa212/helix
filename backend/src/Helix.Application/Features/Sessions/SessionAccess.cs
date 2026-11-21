using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.Classes.Common;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Sessions;

internal static class SessionAccess
{
    public static void RequireScheduleManager(AuthenticatedActor actor)
    {
        if (actor.Role is not (UserRole.Admin or UserRole.Coordinator))
        {
            throw new ForbiddenAccessException("Only coordinators or administrators may manage session scheduling.");
        }
    }

    public static void RequireAssignedMentor(AuthenticatedActor actor, long? mentorId)
    {
        if (actor.Role != UserRole.Mentor || mentorId != actor.Id)
        {
            throw new ForbiddenAccessException("Only the assigned mentor may manage this session.");
        }
    }

    public static async Task EnsureNoOverlapAsync(
        IApplicationDbContext context,
        long classId,
        long mentorId,
        DateOnly sessionDate,
        TimeOnly startTime,
        TimeOnly endTime,
        long? excludedSessionId,
        CancellationToken cancellationToken)
    {
        var overlaps = await context.Sessions
            .AsNoTracking()
            .AnyAsync(session =>
                session.Id != excludedSessionId
                && session.SessionDate == sessionDate
                && session.Status != SessionStatus.Cancelled
                && startTime < session.EndTime
                && endTime > session.StartTime
                && (session.ClassId == classId || session.MentorId == mentorId),
                cancellationToken);

        if (overlaps)
        {
            throw new ConflictException("The class or assigned mentor already has an overlapping session.");
        }

        var reservations = await context.Classes.AsNoTracking()
            .Include(c => c.Course).ThenInclude(c => c.Program)
            .Where(c => c.Id != classId && c.MentorId == mentorId
                && (c.Status == ClassStatus.Upcoming || c.Status == ClassStatus.InProgress)
                && c.Course.Status == CourseStatus.Active && c.Course.Program.Status == ProgramStatus.Active
                && c.StartDate <= sessionDate && c.EndDate >= sessionDate && c.ScheduleSlots != null)
            .ToListAsync(cancellationToken);
        var candidate = new Class
        {
            Course = new Course { Program = new Helix.Domain.Entities.Program { Status = ProgramStatus.Draft } },
            Sessions = [new Session { Status = SessionStatus.Upcoming, SessionDate = sessionDate, StartTime = startTime, EndTime = endTime }]
        };
        var reason = MentorScheduleConflictChecker.FindReason(candidate, reservations, []);
        if (reason is not null) throw new ConflictException(reason);
    }
}
