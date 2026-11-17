using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.HopeSchool;

/// <summary>
/// The single rule for which classes Hope School may look into (read-only class workspace).
/// A class is visible when it is not archived, its program is Active or Completed, and at least
/// one Hope School student is or was enrolled in it. Hidden and missing classes look the same
/// to the caller (404). No write endpoint is ever opened to Hope School.
/// </summary>
public static class HopeSchoolClassAccess
{
    /// <summary>
    /// Product decision (2026-11-16): inside a visible class, Hope School sees every student of
    /// the class, not only its own students. Rows still say which students are Hope's.
    /// </summary>
    public const bool WholeClassVisible = true;

    public static async Task<AuthenticatedActor> RequireActorAsync(
        IApplicationDbContext context, ICurrentUserService currentUser, CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(context, currentUser, cancellationToken);
        // The workspace is the Hope School view only; staff use their own screens.
        if (actor.Role != UserRole.HopeSchoolRepresentative)
        {
            throw new ForbiddenAccessException(
                "Only Hope School Representatives can view the Hope School workspace.",
                "HOPE_WORKSPACE_FORBIDDEN");
        }
        return actor;
    }

    public static IQueryable<Class> VisibleClasses(IApplicationDbContext context)
    {
        var hopeIds = HopeSchoolStudentScope.StudentIds(context);
        return context.Classes.AsNoTracking()
            .Where(c => c.Status != ClassStatus.Archived
                && (c.Course.Program.Status == ProgramStatus.Active
                    || c.Course.Program.Status == ProgramStatus.Completed)
                && c.Enrollments.Any(e => hopeIds.Contains(e.StudentId)));
    }

    /// <summary>
    /// Ids of visible classes as a server-side subquery. Every Hope School count or list of a
    /// student's classes uses it, so nothing points at a class the representative cannot open.
    /// </summary>
    public static IQueryable<long> VisibleClassIds(IApplicationDbContext context) =>
        VisibleClasses(context).Select(c => c.Id);

    /// <summary>The visible class and its program, or 404.</summary>
    public static async Task<(long ClassId, Program Program)> LoadVisibleClassAsync(
        IApplicationDbContext context, long classId, CancellationToken cancellationToken)
    {
        var programId = await VisibleClasses(context)
            .Where(c => c.Id == classId)
            .Select(c => (long?)c.Course.ProgramId)
            .FirstOrDefaultAsync(cancellationToken);
        if (programId is null)
            throw new NotFoundException(nameof(Class), classId, "HOPE_CLASS_NOT_FOUND");

        var program = await context.Programs.AsNoTracking()
            .FirstAsync(p => p.Id == programId.Value, cancellationToken);
        return (classId, program);
    }
}
