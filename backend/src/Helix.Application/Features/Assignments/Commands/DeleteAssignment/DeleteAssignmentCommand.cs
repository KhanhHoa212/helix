using FluentValidation;
using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Exercises;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Assignments.Commands.DeleteAssignment;

public record DeleteAssignmentCommand(
    long AssignmentId,
    DateTimeOffset ExpectedUpdatedAt,
    int? AcknowledgedSubmittedStudents = null) : IRequest, IAuditableCommand
{
    public string AuditAction => "Assignment.Deleted";
    public string AuditEntityType => "Class";
    public string? AuditEntityId => null;
}

public class DeleteAssignmentCommandValidator : AbstractValidator<DeleteAssignmentCommand>
{
    public DeleteAssignmentCommandValidator()
    {
        RuleFor(x => x.AssignmentId).GreaterThan(0);
        RuleFor(x => x.ExpectedUpdatedAt).NotEmpty();
        RuleFor(x => x.AcknowledgedSubmittedStudents).GreaterThanOrEqualTo(0)
            .When(x => x.AcknowledgedSubmittedStudents.HasValue);
    }
}

public class DeleteAssignmentCommandHandler(IApplicationDbContext context, ICurrentUserService user, IAuditScope? auditScope = null)
    : IRequestHandler<DeleteAssignmentCommand>
{
    public Task Handle(DeleteAssignmentCommand request, CancellationToken cancellationToken) =>
        context.ExecuteAssignmentDeletionAsync(token => DeleteAsync(request, token), cancellationToken);

    private async Task DeleteAsync(DeleteAssignmentCommand request, CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(context, user, cancellationToken);
        var assignment = await context.Assignments.Include(x => x.Class)
            .SingleOrDefaultAsync(x => x.Id == request.AssignmentId, cancellationToken)
            ?? throw new NotFoundException(nameof(Assignment), request.AssignmentId);
        AssignmentAccess.RequireAssignedMentor(actor, assignment.Class.MentorId);
        if (assignment.UpdatedAt != request.ExpectedUpdatedAt)
            throw new ConflictException("The assignment changed. Refresh before deleting it.");

        var exercise = await context.AssignmentExercises.SingleOrDefaultAsync(x => x.AssignmentId == assignment.Id, cancellationToken);
        if (exercise is not null && Exercises.Commands.ExtractExercise.ExerciseExtractionState.IsRunning(exercise))
            throw new ConflictException("The exercise file is being read. Wait for it to finish before deleting this assignment.");

        var submissions = await context.Submissions.Where(x => x.AssignmentId == assignment.Id)
            .Include(x => x.Files).ToListAsync(cancellationToken);
        // Deleting also erases students' work and grades. Once anyone has submitted, the mentor must
        // confirm the exact number of students they were shown; a mismatch (someone submitted while
        // the dialog was open) is refused so the decision is never made on a stale count.
        var submittedStudents = submissions.Where(x => x.Status != SubmissionStatus.NotSubmitted)
            .Select(x => x.StudentId).Distinct().Count();
        if (submittedStudents > 0 && request.AcknowledgedSubmittedStudents != submittedStudents)
            throw new ConflictException(
                $"{submittedStudents} student(s) have submitted this assignment. Deleting it also deletes their submissions and grades; confirm with the current count to continue.",
                AssignmentConflictCodes.HasSubmissions);
        var attachments = await context.AssignmentAttachments.Where(x => x.AssignmentId == assignment.Id).ToListAsync(cancellationToken);
        var responses = await context.ExerciseResponseDrafts.Where(x => x.AssignmentId == assignment.Id).ToListAsync(cancellationToken);
        var notifications = await context.Notifications.Where(x => x.LinkUrl == "/student/assignments/" + assignment.Id)
            .ToListAsync(cancellationToken);
        var keys = attachments.Select(x => x.FileUrl).Concat(submissions.SelectMany(x => x.Files).Select(x => x.FileUrl)).ToList();
        if (exercise is not null)
        {
            keys.Add(exercise.SourceKey);
            keys.AddRange(ExerciseJson.Pages(exercise.PagesJson).Select(x => x.ImageKey));
            if (exercise.QuestionImagesJson is not null)
                keys.AddRange(ExerciseJson.Read<Dictionary<string, string>>(exercise.QuestionImagesJson).Values);
            context.AssignmentExercises.Remove(exercise);
        }
        // One SaveChanges transaction: the FK cascades remove grades, comments and
        // submission files. Restrict FKs prevent a concurrent new submission from
        // being silently missed. No storage deletion runs before this commits.
        context.Submissions.RemoveRange(submissions);
        context.AssignmentAttachments.RemoveRange(attachments);
        context.ExerciseResponseDrafts.RemoveRange(responses);
        context.Notifications.RemoveRange(notifications);
        // Submissions, grades and comments are removed with it, so the audit row is the trace left.
        auditScope?.Enrich(assignment.ClassId.ToString(),
            $"Assignment #{assignment.Id} \"{assignment.Title}\" deleted with the work of {submittedStudents} student(s) ({submissions.Count} submission record(s)).");
        context.Assignments.Remove(assignment);
        foreach (var key in keys.Where(x => !string.IsNullOrWhiteSpace(x)).Distinct(StringComparer.Ordinal))
            context.AssignmentFileDeletions.Add(new AssignmentFileDeletion { StorageKey = key, RetryAt = DateTimeOffset.UtcNow });
        try { await context.SaveChangesAsync(cancellationToken); }
        catch (DbUpdateException exception)
        {
            throw new ConflictException("The assignment changed or received new work. Refresh before deleting it.", exception);
        }
    }
}
