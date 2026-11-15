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

    // The older fixed-paper Placement test is retired. Its assessments, attempts and results stay in the database and
    // stay readable, but nothing may create, change or take one. Adaptive Placement is the only placement flow.
    public const string LegacyPlacementRetiredCode = "CATALOG_LEGACY_PLACEMENT_RETIRED";

    public static ConflictException LegacyPlacementRetired() => new(
        "The older Placement test is retired. It can no longer be created, edited or taken. Existing attempts and results are kept.",
        LegacyPlacementRetiredCode);

    public static void RequireStudent(AuthenticatedActor actor)
    {
        if (actor.Role != UserRole.Student)
        {
            throw new ForbiddenAccessException("Only students may take assessments.");
        }
    }
}
