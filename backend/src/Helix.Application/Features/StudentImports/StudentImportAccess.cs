using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Domain.Enums;

namespace Helix.Application.Features.StudentImports;

internal static class StudentImportAccess
{
    public static void RequireRepresentative(AuthenticatedActor actor)
    {
        if (actor.Role != UserRole.HopeSchoolRepresentative)
            throw new ForbiddenAccessException("Only Hope School representatives may submit student imports.", "IMPORT_ACCESS_DENIED");
    }

    public static void RequireReviewer(AuthenticatedActor actor)
    {
        if (actor.Role is not (UserRole.Admin or UserRole.Coordinator))
            throw new ForbiddenAccessException("Only coordinators and administrators may review student imports.", "IMPORT_ACCESS_DENIED");
    }

    public static void RequireReader(AuthenticatedActor actor)
    {
        if (actor.Role is not (UserRole.Admin or UserRole.Coordinator or UserRole.HopeSchoolRepresentative))
            throw new ForbiddenAccessException("You do not have access to student imports.", "IMPORT_ACCESS_DENIED");
    }
}
