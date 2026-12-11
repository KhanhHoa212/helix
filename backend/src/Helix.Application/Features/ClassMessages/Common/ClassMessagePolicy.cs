using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.ClassMessages.Common;

public static class ClassMessagePolicy
{
    public const int MaxFilesPerMessage = 5;
    public const int MaxContentLength = 2000;

    public sealed record ResolvedClassAccess(
        AuthenticatedActor Actor,
        long ClassId,
        string ClassName,
        long? ClassMentorId,
        long TargetStudentId);

    public static async Task<(AuthenticatedActor Actor, long ClassId, string ClassName, long? ClassMentorId)> EnsureMentorClassAccessAsync(
        IApplicationDbContext context,
        ICurrentUserService currentUser,
        long classId,
        CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(context, currentUser, cancellationToken);
        if (actor.Role != UserRole.Mentor)
        {
            throw new ForbiddenAccessException("Only the class mentor can access all student Q&A threads.");
        }

        // Collapse class lookup and session mentor check into a single SQL roundtrip.
        var cls = await context.Classes.AsNoTracking()
            .Where(c => c.Id == classId)
            .Select(c => new
            {
                c.Id,
                c.Name,
                c.MentorId,
                TeachesSession = c.MentorId != actor.Id && context.Sessions
                    .Any(s => s.ClassId == c.Id && s.MentorId == actor.Id)
            })
            .SingleOrDefaultAsync(cancellationToken)
            ?? throw new NotFoundException(nameof(Class), classId);

        if (cls.MentorId != actor.Id && !cls.TeachesSession)
        {
            throw new ForbiddenAccessException("You are not assigned as a mentor for this class.");
        }

        return (actor, cls.Id, cls.Name, cls.MentorId ?? actor.Id);
    }

    public static async Task<ResolvedClassAccess> EnsureThreadAccessAsync(
        IApplicationDbContext context,
        ICurrentUserService currentUser,
        long classId,
        long? requestedStudentId,
        CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(context, currentUser, cancellationToken);

        if (actor.Role == UserRole.Student)
        {
            // Single SQL roundtrip: verify class existence and active student enrollment together.
            var row = await context.Classes.AsNoTracking()
                .Where(c => c.Id == classId)
                .Select(c => new
                {
                    c.Id,
                    c.Name,
                    c.MentorId,
                    Enrolled = context.Enrollments.Any(e =>
                        e.ClassId == c.Id
                        && e.StudentId == actor.Id
                        && e.Status == EnrollmentStatus.Active)
                })
                .SingleOrDefaultAsync(cancellationToken)
                ?? throw new NotFoundException(nameof(Class), classId);

            if (!row.Enrolled)
            {
                throw new ForbiddenAccessException("You are not actively enrolled in this class.");
            }

            return new ResolvedClassAccess(actor, row.Id, row.Name, row.MentorId, actor.Id);
        }

        if (actor.Role == UserRole.Mentor)
        {
            if (!requestedStudentId.HasValue || requestedStudentId.Value <= 0)
            {
                throw new ValidationException("studentId", "A studentId is required to open a student conversation.");
            }

            var targetId = requestedStudentId.Value;

            // Single SQL roundtrip: verify class, mentor assignment, and target student membership together.
            var row = await context.Classes.AsNoTracking()
                .Where(c => c.Id == classId)
                .Select(c => new
                {
                    c.Id,
                    c.Name,
                    c.MentorId,
                    TeachesSession = c.MentorId != actor.Id && context.Sessions
                        .Any(s => s.ClassId == c.Id && s.MentorId == actor.Id),
                    StudentBelongs = context.Enrollments
                        .Any(e => e.ClassId == c.Id && e.StudentId == targetId)
                        || context.ClassMessages
                        .Any(m => m.ClassId == c.Id && m.StudentId == targetId)
                })
                .SingleOrDefaultAsync(cancellationToken)
                ?? throw new NotFoundException(nameof(Class), classId);

            if (row.MentorId != actor.Id && !row.TeachesSession)
            {
                throw new ForbiddenAccessException("You are not assigned as a mentor for this class.");
            }

            if (!row.StudentBelongs)
            {
                throw new NotFoundException("Student enrollment in class", targetId);
            }

            return new ResolvedClassAccess(actor, row.Id, row.Name, row.MentorId ?? actor.Id, targetId);
        }

        throw new ForbiddenAccessException("Only enrolled students and the class mentor can access class Q&A.");
    }
}
