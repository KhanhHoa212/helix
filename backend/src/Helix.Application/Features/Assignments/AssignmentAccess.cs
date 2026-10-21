using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Domain.Enums;

namespace Helix.Application.Features.Assignments;

internal static class AssignmentAccess
{
    public static void RequireAssignedMentor(AuthenticatedActor actor, long? mentorId)
    {
        if (actor.Role != UserRole.Mentor || mentorId != actor.Id)
        {
            throw new ForbiddenAccessException("Only the assigned mentor may manage this assignment.");
        }
    }
}
