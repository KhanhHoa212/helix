using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Domain.Enums;

namespace Helix.Application.Features.Assessments;

internal static class AssessmentAccess
{
    public static void RequireCoordinator(AuthenticatedActor actor)
    {
        if (actor.Role != UserRole.Coordinator && actor.Role != UserRole.Admin)
        {
            throw new ForbiddenAccessException("Only coordinators may manage placement assessments.");
        }
    }

    public static void RequireMentorOfClass(AuthenticatedActor actor, long? mentorId)
    {
        if (actor.Role != UserRole.Mentor || mentorId != actor.Id)
        {
            throw new ForbiddenAccessException("Only the assigned mentor may manage this class test.");
        }
    }

    public static void RequireStudent(AuthenticatedActor actor)
    {
        if (actor.Role != UserRole.Student)
        {
            throw new ForbiddenAccessException("Only students may take assessments.");
        }
    }
}
