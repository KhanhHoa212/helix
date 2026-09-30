using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Assignments;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Exercises;

internal static class ExerciseAccess
{
    public static async Task<(Assignment Assignment, long StudentId)> StudentAsync(IApplicationDbContext context,
        ICurrentUserService currentUser, long assignmentId, CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(context, currentUser, cancellationToken);
        if (actor.Role != UserRole.Student) throw new ForbiddenAccessException("Only students may access this exercise form.");
        var assignment = await context.Assignments.AsNoTracking().Include(a => a.Exercise)
            .SingleOrDefaultAsync(a => a.Id == assignmentId && a.Status != AssignmentStatus.Draft, cancellationToken)
            ?? throw new NotFoundException(nameof(Assignment), assignmentId);
        if (!await context.Enrollments.AsNoTracking().AnyAsync(e => e.ClassId == assignment.ClassId &&
            e.StudentId == actor.Id && e.Status == EnrollmentStatus.Active, cancellationToken))
            throw new ForbiddenAccessException("You are not enrolled in this class.");
        if (assignment.Exercise is not { Status: "approved" }) throw new ConflictException("No approved exercise is available.");
        return (assignment, actor.Id);
    }

    public static async Task<Assignment> MentorAsync(IApplicationDbContext context, ICurrentUserService currentUser,
        long assignmentId, bool readOnly, CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(context, currentUser, cancellationToken);
        var query = context.Assignments.Include(a => a.Class).Include(a => a.Exercise).AsQueryable();
        if (readOnly) query = query.AsNoTracking();
        var assignment = await query.SingleOrDefaultAsync(a => a.Id == assignmentId, cancellationToken)
            ?? throw new NotFoundException(nameof(Assignment), assignmentId);
        AssignmentAccess.RequireAssignedMentor(actor, assignment.Class.MentorId);
        return assignment;
    }

    public static void RequireDraft(Assignment assignment)
    {
        if (assignment.Status != AssignmentStatus.Draft)
            throw new ConflictException("Published exercise content is immutable. Create a new assignment for a revised exercise.");
    }

    public static AssignmentExercise Required(Assignment assignment) => assignment.Exercise
        ?? throw new NotFoundException("AssignmentExercise", assignment.Id);

    public static void RequireVersion(AssignmentExercise exercise, DateTimeOffset expected)
    {
        if (exercise.UpdatedAt != expected) throw new ConflictException("The exercise changed. Refresh before saving.");
    }

    public static async Task SaveAsync(IApplicationDbContext context, CancellationToken cancellationToken)
    {
        try { await context.SaveChangesAsync(cancellationToken); }
        catch (DbUpdateConcurrencyException exception) { throw new ConflictException("The exercise changed. Refresh and try again.", exception); }
    }
}
