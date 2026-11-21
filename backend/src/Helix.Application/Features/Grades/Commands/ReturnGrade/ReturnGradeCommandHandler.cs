using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Grades.DTOs;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Grades.Commands.ReturnGrade;

public class ReturnGradeCommandHandler : IRequestHandler<ReturnGradeCommand, GradeDto>
{
    private readonly IApplicationDbContext _context;
    private readonly IAuditScope? _auditScope;
    private readonly ICurrentUserService _currentUser;
    private readonly IDateTimeService _clock;
    private readonly IAppNotificationPublisher _publisher;

    public ReturnGradeCommandHandler(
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

    public async Task<GradeDto> Handle(ReturnGradeCommand request, CancellationToken cancellationToken)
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
            throw new ForbiddenAccessException("Only the assigned mentor may return this grade.");
        }

        if (submission.Status != SubmissionStatus.Graded)
        {
            throw new ConflictException("Only a graded submission can be returned.");
        }

        if (submission.UpdatedAt != request.ExpectedSubmissionUpdatedAt)
        {
            throw new ConflictException("The submission was changed by another request. Refresh and try again.");
        }

        var grade = submission.Grades.SingleOrDefault(item => item.IsCurrent)
            ?? throw new ConflictException("The submission has no current grade to return.");
        submission.Status = SubmissionStatus.Returned;
        _auditScope?.Enrich(submission.Assignment.ClassId.ToString(),
            $"Submission #{submission.Id} (assignment #{submission.AssignmentId}, student #{submission.StudentId}) returned with score {grade.Score}");
        _publisher.Enqueue(
            submission.StudentId,
            NotificationType.GradeReturned,
            "Đã có kết quả bài tập",
            submission.Assignment.Title,
            $"/student/assignments/{submission.AssignmentId}");

        try
        {
            await _context.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateConcurrencyException exception)
        {
            throw new ConflictException("The submission was changed by another request. Refresh and try again.", exception);
        }

        await _publisher.DispatchQueuedRealtimeAsync(cancellationToken);

        return new GradeDto(
            grade.Id, grade.SubmissionId, grade.Score, grade.Feedback,
            grade.IsCurrent, grade.ChangeReason, grade.GradedBy, grade.GradedAt);
    }
}
