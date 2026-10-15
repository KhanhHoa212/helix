using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Domain.Entities;
using Helix.Domain.Enums;

namespace Helix.Application.Features.Classes.Common;

public static class ClassReadScope
{
    // Scope is derived from the active server-side actor, never the requested mentor filter.
    public static IQueryable<Class> Apply(IQueryable<Class> query, AuthenticatedActor actor) => actor.Role switch
    {
        UserRole.Admin or UserRole.Coordinator => query,
        // A substitute assigned to an individual session must still open its Class workspace.
        UserRole.Mentor => query.Where(c => c.MentorId == actor.Id || c.Sessions.Any(s => s.MentorId == actor.Id)),
        UserRole.Student => query.Where(c => c.Enrollments.Any(e => e.StudentId == actor.Id && e.Status == EnrollmentStatus.Active)),
        _ => throw new ForbiddenAccessException("This role cannot read class workspaces.")
    };
}
