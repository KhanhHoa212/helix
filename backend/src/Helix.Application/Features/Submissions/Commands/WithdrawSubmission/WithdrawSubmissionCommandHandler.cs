using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Submissions.DTOs;
using Helix.Application.Features.Exercises;
using Helix.Application.Features.Files;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Submissions.Commands.WithdrawSubmission;

public class WithdrawSubmissionCommandHandler(
    IApplicationDbContext context,
    ICurrentUserService currentUser,
    IDateTimeService clock) : IRequestHandler<WithdrawSubmissionCommand, SubmissionDto>
{
    private readonly IApplicationDbContext _context = context;
    private readonly ICurrentUserService _currentUser = currentUser;
    private readonly IDateTimeService _clock = clock;

    public async Task<SubmissionDto> Handle(WithdrawSubmissionCommand request, CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(_context, _currentUser, cancellationToken);
        if (actor.Role != UserRole.Student)
        {
            throw new ForbiddenAccessException("Only a student may remove their submission.");
        }

        var target = await _context.Submissions.AsNoTracking()
            .Where(item => item.Id == request.SubmissionId)
            .Select(item => new { item.AssignmentId, item.StudentId })
            .SingleOrDefaultAsync(cancellationToken)
            ?? throw new NotFoundException(nameof(Submission), request.SubmissionId);
        if (target.StudentId != actor.Id)
            throw new ForbiddenAccessException("A student may remove only their own submission.");

        SubmissionDto result = null!;
        // Read the policy and clear content under the same assignment/enrollment
        // locks as submission creation, so a concurrent closure cannot be bypassed.
        await _context.ExecuteSubmissionAsync(target.AssignmentId, actor.Id,
            async token => result = await WithdrawAsync(request, actor.Id, token), cancellationToken);
        return result;
    }

    private async Task<SubmissionDto> WithdrawAsync(WithdrawSubmissionCommand request, long studentId,
        CancellationToken cancellationToken)
    {
        var submission = await _context.Submissions
            .Include(item => item.Assignment)
            .Include(item => item.Files)
            .SingleOrDefaultAsync(item => item.Id == request.SubmissionId, cancellationToken);
        if (submission is null)
        {
            throw new NotFoundException(nameof(Submission), request.SubmissionId);
        }

        if (submission.StudentId != studentId)
        {
            throw new ForbiddenAccessException("A student may remove only their own submission.");
        }

        if (submission.Status is not (SubmissionStatus.Submitted or SubmissionStatus.Late))
        {
            throw new ConflictException("This submission can no longer be removed.");
        }

        var now = new DateTimeOffset(DateTime.SpecifyKind(_clock.UtcNow, DateTimeKind.Utc));
        if (now >= submission.Assignment.Deadline)
        {
            throw new ConflictException("The deadline has passed. The submission can no longer be removed.");
        }

        if (submission.UpdatedAt != request.ExpectedUpdatedAt)
        {
            throw new ConflictException("The submission changed. Refresh and try again.");
        }

        var newerAttemptExists = await _context.Submissions.AsNoTracking().AnyAsync(
            item => item.AssignmentId == submission.AssignmentId
                && item.StudentId == studentId
                && item.AttemptNumber > submission.AttemptNumber,
            cancellationToken);
        if (newerAttemptExists)
        {
            throw new ConflictException("Only the latest submission can be removed.");
        }

        if (submission.Assignment.Status is AssignmentStatus.Draft or AssignmentStatus.Closed ||
            !submission.Assignment.AllowResubmission ||
            submission.AttemptNumber >= 1 + submission.Assignment.MaxResubmissionCount)
        {
            throw new ConflictException("This assignment has no available replacement attempt.");
        }
        if (!await _context.Enrollments.AsNoTracking().AnyAsync(e =>
            e.ClassId == submission.Assignment.ClassId && e.StudentId == studentId &&
            e.Status == EnrollmentStatus.Active, cancellationToken))
            throw new ForbiddenAccessException("You are not actively enrolled in this class.");

        var storageKeys = submission.Files.Select(file => file.FileUrl).ToList();
        if (submission.ExerciseAnswersJson is not null)
        {
            await ExerciseResponseState.StageAsync(_context, submission.AssignmentId, studentId,
                submission.ExerciseAnswersJson, cancellationToken);
        }
        _context.SubmissionFiles.RemoveRange(submission.Files);
        submission.Files.Clear();
        submission.TextResponse = null;
        submission.ExerciseAnswersJson = null;
        submission.ExerciseSuggestedScore = null;
        submission.Status = SubmissionStatus.NotSubmitted;
        // Commit the retryable cleanup together with removing file references.
        // A storage outage or process exit after the commit cannot lose the keys.
        FileStorageCleanup.EnqueueAssignmentFiles(_context, storageKeys);

        try
        {
            await _context.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateConcurrencyException exception)
        {
            throw new ConflictException("The submission changed. Refresh and try again.", exception);
        }

        return new SubmissionDto(
            submission.Id, submission.AssignmentId, submission.Assignment.Title,
            submission.StudentId, string.Empty, submission.AttemptNumber, null,
            submission.SubmittedAt, submission.Status, [], null, submission.CreatedAt, submission.UpdatedAt);
    }
}
