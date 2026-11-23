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

    /// <summary>
    /// Hope School may only place students into published programs. The shared
    /// AcademicDeliveryPolicy deliberately allows Draft (coordinators build drafts),
    /// so imports apply this stricter rule on top of it.
    /// </summary>
    public static void RequirePublishedProgram(ProgramStatus status)
    {
        if (status != ProgramStatus.Active)
            throw new ConflictException("Students can only be imported into classes of a published (Active) program.", "IMPORT_PROGRAM_NOT_PUBLISHED");
    }

    public static void RequireReader(AuthenticatedActor actor)
    {
        if (actor.Role is not (UserRole.Admin or UserRole.Coordinator or UserRole.HopeSchoolRepresentative))
            throw new ForbiddenAccessException("You do not have access to student imports.", "IMPORT_ACCESS_DENIED");
    }
}
