using System.Data.Common;
using FluentValidation;
using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Assignments.Commands.DeleteAssignment;
using Helix.Domain.Entities;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Academic.Deletion;

public static class AcademicDeletionConflictCodes
{
    public const string ConfirmationMismatch = "ACADEMIC_DELETE_CONFIRMATION_MISMATCH";
    public const string ExerciseProcessing = "ACADEMIC_DELETE_EXERCISE_PROCESSING";
    public const string Changed = "ACADEMIC_DELETE_CHANGED";
}

/// <summary>
/// Permanently deletes a program, a course or a class together with everything under it: courses, classes, sessions,
/// enrollments, attendance, assignments, submissions and grades. Assessments, question banks, library materials and import
/// batches are NOT deleted: they are unlinked, because the question catalog and the students' answers, results and learning
/// plans are protected by database triggers that refuse DELETE.
/// </summary>
public record DeleteWithContentsCommand(AcademicDeletionKind Kind, long Id, string ConfirmName)
    : IRequest<AcademicDeletionImpact>, IAuditableCommand
{
    public string AuditAction => $"{Kind}.DeletedWithContents";
    public string AuditEntityType => Kind.ToString();
    public string AuditEntityId => Id.ToString();
}

public class DeleteWithContentsCommandValidator : AbstractValidator<DeleteWithContentsCommand>
{
    public DeleteWithContentsCommandValidator()
    {
        RuleFor(x => x.Kind).IsInEnum();
        RuleFor(x => x.Id).GreaterThan(0);
        RuleFor(x => x.ConfirmName).NotEmpty().MaximumLength(200);
    }
}

public class DeleteWithContentsCommandHandler(
    IApplicationDbContext context, IDateTimeService clock, IAuditScope? auditScope = null)
    : IRequestHandler<DeleteWithContentsCommand, AcademicDeletionImpact>
{
    public async Task<AcademicDeletionImpact> Handle(DeleteWithContentsCommand request, CancellationToken cancellationToken)
    {
        var root = new AcademicDeletionRoot(request.Kind, request.Id);
        var name = await AcademicDeletionScope.NameAsync(context, root, cancellationToken)
            ?? throw new NotFoundException(AcademicDeletionScope.EntityName(root.Kind), root.Id);

        // The server checks the typed name itself; the dialog's disabled button is only a convenience.
        if (!string.Equals(request.ConfirmName.Trim(), name.Trim(), StringComparison.Ordinal))
            throw new ConflictException("Type the exact name to confirm the deletion.",
                AcademicDeletionConflictCodes.ConfirmationMismatch);

        if (await context.AssignmentExercises.AnyAsync(x => x.Status == "processing"
                && AcademicDeletionScope.Assignments(context, root).Any(a => a.Id == x.AssignmentId), cancellationToken))
            throw new ConflictException("An assignment file is still being converted. Wait for it to finish, then try again.",
                AcademicDeletionConflictCodes.ExerciseProcessing);

        AcademicDeletionImpact? impact = null;
        try
        {
            // Serializable, so a file attached or a submission started while the key list is being read is either seen
            // by it or fails the transaction; neither can leave a storage object nobody knows to remove.
            await context.ExecuteAcademicDeletionAsync(async token =>
            {
                impact = await AcademicDeletionScope.ReadAsync(context, root, clock.UtcNow, token)
                    ?? throw new NotFoundException(AcademicDeletionScope.EntityName(root.Kind), root.Id);
                await QueueStorageObjectsAsync(root, token);
                await DeleteContentsAsync(root, token);
            }, cancellationToken);
        }
        // A submission or enrollment arriving between the statements trips a Restrict foreign key (set-based deletes raise the
        // provider's own exception, saves raise DbUpdateException), and Serializable can refuse the commit. The transaction
        // rolled back, so nothing was removed.
        catch (Exception exception) when (exception is DbUpdateException
            || exception is DbException { SqlState: "23503" or "40001" or "40P01" })
        {
            throw new ConflictException("The record changed while it was being deleted. Refresh and try again.",
                exception, AcademicDeletionConflictCodes.Changed);
        }

        var done = impact!;
        auditScope?.Enrich(root.Id.ToString(),
            $"{root.Kind} #{root.Id} \"{done.Name}\" deleted with {done.Courses} course(s), {done.Classes} class(es), "
            + $"{done.EnrolledStudents} enrolled student(s), {done.Sessions} session(s), {done.AttendanceRecords} attendance record(s), "
            + $"{done.Assignments} assignment(s) and {done.Submissions} submission(s). "
            + $"Kept and unlinked: {done.AssessmentsDetached} assessment(s), {done.QuestionBanksDetached} question bank(s), {done.MaterialsKept} material(s).");
        return done;
    }

    // Storage objects go through the same durable journal an assignment delete uses, written in this transaction;
    // nothing is deleted from storage until the database commit, and a failed storage call is retried later.
    private async Task QueueStorageObjectsAsync(AcademicDeletionRoot root, CancellationToken token)
    {
        var assignmentIds = AcademicDeletionScope.Assignments(context, root).Select(a => a.Id);
        var classes = AcademicDeletionScope.Classes(context, root);
        var keys = new HashSet<string>(StringComparer.Ordinal);
        keys.UnionWith(await context.AssignmentAttachments.Where(a => assignmentIds.Contains(a.AssignmentId))
            .Select(a => a.FileUrl).ToListAsync(token));
        keys.UnionWith(await context.SubmissionFiles
            .Where(f => context.Submissions.Any(s => s.Id == f.SubmissionId && assignmentIds.Contains(s.AssignmentId)))
            .Select(f => f.FileUrl).ToListAsync(token));
        var exercises = await context.AssignmentExercises.AsNoTracking()
            .Where(x => assignmentIds.Contains(x.AssignmentId)).ToListAsync(token);
        foreach (var exercise in exercises) keys.UnionWith(AssignmentFileKeys.OfExercise(exercise));
        // A finished or failed export already journals its own file, but one still being written does not: its worker may
        // upload after this row is gone, so its key is queued here too (a duplicate journal row is harmless).
        keys.UnionWith(await context.AttendanceExports
            .Where(e => e.StorageKey != null && classes.Any(c => c.Id == e.ClassId))
            .Select(e => e.StorageKey!).ToListAsync(token));

        var now = DateTimeOffset.UtcNow;
        foreach (var key in keys.Where(k => !string.IsNullOrWhiteSpace(k)))
            context.AssignmentFileDeletions.Add(new AssignmentFileDeletion { StorageKey = key, RetryAt = now });
        await context.SaveChangesAsync(token);
    }

    private async Task DeleteContentsAsync(AcademicDeletionRoot root, CancellationToken token)
    {
        var classes = AcademicDeletionScope.Classes(context, root);
        var assignments = AcademicDeletionScope.Assignments(context, root);

        // 1. Unlink what must survive. The catalog, students' answers and results are append-only in the database.
        //    Under a program both links go; under a course or a class only the class link does, so an assessment tied
        //    to the parent program stays in that program.
        if (root.Kind == AcademicDeletionKind.Program)
        {
            await AcademicDeletionScope.Assessments(context, root).ExecuteUpdateAsync(s => s
                .SetProperty(a => a.ProgramId, (long?)null).SetProperty(a => a.ClassId, (long?)null), token);
            await AcademicDeletionScope.QuestionBanks(context, root).ExecuteUpdateAsync(s => s
                .SetProperty(b => b.ProgramId, (long?)null).SetProperty(b => b.ClassId, (long?)null), token);
        }
        else
        {
            await AcademicDeletionScope.Assessments(context, root).ExecuteUpdateAsync(s => s
                .SetProperty(a => a.ClassId, (long?)null), token);
            await AcademicDeletionScope.QuestionBanks(context, root).ExecuteUpdateAsync(s => s
                .SetProperty(b => b.ClassId, (long?)null), token);
        }
        // Hope School submission history stays; only its link to the deleted class goes.
        await context.ImportBatches.Where(b => classes.Any(c => c.Id == b.ClassId))
            .ExecuteUpdateAsync(s => s.SetProperty(b => b.ClassId, (long?)null), token);

        // 2. Delete from the bottom up. Grades, comments, submission files, attachments, attendance and session
        //    materials follow their parent through database cascades; materials are unlinked by SET NULL.
        await context.Notifications.Where(n => assignments.Any(a => n.LinkUrl == "/student/assignments/" + a.Id.ToString()))
            .ExecuteDeleteAsync(token);
        await context.ExerciseResponseDrafts.Where(x => assignments.Any(a => a.Id == x.AssignmentId)).ExecuteDeleteAsync(token);
        await context.AssignmentExercises.Where(x => assignments.Any(a => a.Id == x.AssignmentId)).ExecuteDeleteAsync(token);
        await AcademicDeletionScope.Submissions(context, root).ExecuteDeleteAsync(token);
        await assignments.ExecuteDeleteAsync(token);
        await context.AttendanceExports.Where(e => classes.Any(c => c.Id == e.ClassId)).ExecuteDeleteAsync(token);
        await context.Enrollments.Where(e => classes.Any(c => c.Id == e.ClassId)).ExecuteDeleteAsync(token);
        await AcademicDeletionScope.Sessions(context, root).ExecuteDeleteAsync(token);
        await classes.ExecuteDeleteAsync(token);

        // 3. The last step is the only one that depends on the root. A class stops after its own row.
        if (root.Kind != AcademicDeletionKind.Class)
            await AcademicDeletionScope.Courses(context, root).ExecuteDeleteAsync(token);
        if (root.Kind == AcademicDeletionKind.Program)
            await context.Programs.Where(p => p.Id == root.Id).ExecuteDeleteAsync(token);
    }
}
