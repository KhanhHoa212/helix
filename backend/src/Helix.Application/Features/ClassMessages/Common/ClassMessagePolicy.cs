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

        var cls = await context.Classes.AsNoTracking()
            .Where(c => c.Id == classId)
            .Select(c => new { c.Id, c.Name, c.MentorId })
            .SingleOrDefaultAsync(cancellationToken)
            ?? throw new NotFoundException(nameof(Class), classId);

        var teachesClass = cls.MentorId == actor.Id
            || await context.Sessions.AsNoTracking()
                .AnyAsync(s => s.ClassId == classId && s.MentorId == actor.Id, cancellationToken);

        if (!teachesClass)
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

        var cls = await context.Classes.AsNoTracking()
            .Where(c => c.Id == classId)
            .Select(c => new { c.Id, c.Name, c.MentorId })
            .SingleOrDefaultAsync(cancellationToken)
            ?? throw new NotFoundException(nameof(Class), classId);

        if (actor.Role == UserRole.Student)
        {
            var enrolled = await context.Enrollments.AsNoTracking()
                .AnyAsync(e => e.ClassId == classId
                    && e.StudentId == actor.Id
                    && e.Status == EnrollmentStatus.Active, cancellationToken);

            if (!enrolled)
            {
                throw new ForbiddenAccessException("You are not actively enrolled in this class.");
            }

            return new ResolvedClassAccess(actor, cls.Id, cls.Name, cls.MentorId, actor.Id);
        }

        if (actor.Role == UserRole.Mentor)
        {
            var teachesClass = cls.MentorId == actor.Id
                || await context.Sessions.AsNoTracking()
                    .AnyAsync(s => s.ClassId == classId && s.MentorId == actor.Id, cancellationToken);

            if (!teachesClass)
            {
                throw new ForbiddenAccessException("You are not assigned as a mentor for this class.");
            }

            if (!requestedStudentId.HasValue || requestedStudentId.Value <= 0)
            {
                throw new ValidationException("studentId", "A studentId is required to open a student conversation.");
            }

            var studentBelongs = await context.Enrollments.AsNoTracking()
                    .AnyAsync(e => e.ClassId == classId && e.StudentId == requestedStudentId.Value, cancellationToken)
                || await context.ClassMessages.AsNoTracking()
                    .AnyAsync(m => m.ClassId == classId && m.StudentId == requestedStudentId.Value, cancellationToken);

            if (!studentBelongs)
            {
                throw new NotFoundException("Student enrollment in class", requestedStudentId.Value);
            }

            return new ResolvedClassAccess(actor, cls.Id, cls.Name, cls.MentorId ?? actor.Id, requestedStudentId.Value);
        }

        throw new ForbiddenAccessException("Only enrolled students and the class mentor can access class Q&A.");
    }
}
