using Helix.Application.Common.Exceptions;
using Helix.Domain.Entities;
using Helix.Domain.Enums;

namespace Helix.Application.Common.Security;

/// <summary>The same visibility boundary is used by the timetable and private calendar sync.</summary>
public static class SessionReadScope
{
    public static IQueryable<Session> Apply(IQueryable<Session> query, AuthenticatedActor actor) => actor.Role switch
    {
        UserRole.Coordinator or UserRole.Admin => query,
        UserRole.Mentor => query.Where(s => s.MentorId == actor.Id),
        UserRole.Student => query.Where(s => s.Class.Enrollments.Any(e => e.StudentId == actor.Id && e.Status == EnrollmentStatus.Active)),
        _ => throw new ForbiddenAccessException("The user cannot list sessions.")
    };
}
