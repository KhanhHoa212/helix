using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Domain.Enums;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Sessions;

internal static class SessionAccess
{
    public static void RequireCoordinator(AuthenticatedActor actor)
    {
        if (actor.Role != UserRole.Coordinator)
        {
            throw new ForbiddenAccessException("Only coordinators may manage session scheduling.");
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
    }
}
