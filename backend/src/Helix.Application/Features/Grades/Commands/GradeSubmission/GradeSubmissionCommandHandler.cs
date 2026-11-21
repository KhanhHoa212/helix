using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Grades.DTOs;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Grades.Commands.GradeSubmission;

public class GradeSubmissionCommandHandler : IRequestHandler<GradeSubmissionCommand, GradeDto>
{
    private readonly IApplicationDbContext _context;
    private readonly IAuditScope? _auditScope;
    private readonly ICurrentUserService _currentUser;
    private readonly IDateTimeService _clock;
    private readonly IAppNotificationPublisher _publisher;

    public GradeSubmissionCommandHandler(
        IApplicationDbContext context,
        ICurrentUserService currentUser,
        IDateTimeService clock,
        IAppNotificationPublisher publisher,
        IAuditScope? auditScope = null)
    {
        _context = context;
        _auditScope = auditScope;
        _currentUser = currentUser;
        _clock = clock;
        _publisher = publisher;
    }

    public async Task<GradeDto> Handle(GradeSubmissionCommand request, CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(_context, _currentUser, cancellationToken);
        var submission = await _context.Submissions
            .Include(item => item.Assignment)
                .ThenInclude(assignment => assignment.Class)
            .Include(item => item.Grades)
            .SingleOrDefaultAsync(item => item.Id == request.SubmissionId, cancellationToken);

        if (submission is null)
        {
            throw new NotFoundException(nameof(Submission), request.SubmissionId);
        }

        if (actor.Role != UserRole.Mentor || submission.Assignment.Class.MentorId != actor.Id)
        {
            throw new ForbiddenAccessException("Only the assigned mentor may grade this submission.");
        }

        if (submission.Status is not (SubmissionStatus.Submitted or SubmissionStatus.Late or SubmissionStatus.Graded or SubmissionStatus.Returned))
        {
            throw new ConflictException("The submission is not in a gradable state.");
        }

        if (submission.UpdatedAt != request.ExpectedSubmissionUpdatedAt)
        {
            throw new ConflictException("The submission was changed by another request. Refresh and try again.");
        }

        var now = new DateTimeOffset(DateTime.SpecifyKind(_clock.UtcNow, DateTimeKind.Utc));
        var newerAttemptExists = await _context.Submissions.AsNoTracking().AnyAsync(
            item => item.AssignmentId == submission.AssignmentId
                && item.StudentId == submission.StudentId
                && item.AttemptNumber > submission.AttemptNumber,
            cancellationToken);
        if (newerAttemptExists)
        {
            throw new ConflictException("Only the student's latest submission may be graded.");
        }

        if (request.Score > submission.Assignment.MaxScore)
        {
            throw new ConflictException($"Score must be between 0 and {submission.Assignment.MaxScore}.");
        }

        var currentGrade = submission.Grades.SingleOrDefault(grade => grade.IsCurrent);
        var notifyCorrection = submission.Status == SubmissionStatus.Returned && currentGrade is not null
            && (currentGrade.Score != request.Score || currentGrade.Feedback != request.Feedback.Trim());
        if (currentGrade is not null && string.IsNullOrWhiteSpace(request.ChangeReason))
        {
            throw new ConflictException("A change reason is required when revising a grade.");
        }

        if (currentGrade is not null)
        {
            currentGrade.IsCurrent = false;
        }

        var grade = new Grade
        {
            SubmissionId = submission.Id,
            Score = request.Score,
            Feedback = request.Feedback.Trim(),
            IsCurrent = true,
            ChangeReason = string.IsNullOrWhiteSpace(request.ChangeReason) ? null : request.ChangeReason.Trim(),
            GradedBy = actor.Id,
            GradedAt = now
        };

        _context.Grades.Add(grade);
        // Score and reason only; written feedback stays out of the audit trail.
        _auditScope?.Enrich(submission.Assignment.ClassId.ToString(),
            $"Submission #{submission.Id} (assignment #{submission.AssignmentId}, student #{submission.StudentId})\nScore: {(currentGrade is null ? "" : currentGrade.Score + " -> ")}{grade.Score}"
            + (grade.ChangeReason is null ? "" : $"\nReason: {grade.ChangeReason}"));
        if (submission.Status != SubmissionStatus.Returned)
        {
            submission.Status = SubmissionStatus.Graded;
        }
        // Regrading an already graded/returned submission must also advance the
        // version checked by the next mentor edit.
        submission.UpdatedAt = now;
        if (notifyCorrection)
            _publisher.Enqueue(submission.StudentId, NotificationType.GradeReturned,
                "Kết quả bài tập đã được cập nhật", submission.Assignment.Title,
                $"/student/assignments/{submission.AssignmentId}");

        try
        {
            await _context.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateConcurrencyException exception)
        {
            throw new ConflictException("The submission was graded by another request. Refresh and try again.", exception);
        }

        if (notifyCorrection) await _publisher.DispatchQueuedRealtimeAsync(cancellationToken);
        return new GradeDto(
            grade.Id, grade.SubmissionId, grade.Score, grade.Feedback,
            grade.IsCurrent, grade.ChangeReason, grade.GradedBy, grade.GradedAt);
    }
}
