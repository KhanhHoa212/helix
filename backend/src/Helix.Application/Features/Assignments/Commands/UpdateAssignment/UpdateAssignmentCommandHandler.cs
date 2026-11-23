using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Assignments.DTOs;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Assignments.Commands.UpdateAssignment;

public class UpdateAssignmentCommandHandler : IRequestHandler<UpdateAssignmentCommand, AssignmentDto>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;
    private readonly IDateTimeService _clock;
    private readonly IAppNotificationPublisher? _publisher;

    public UpdateAssignmentCommandHandler(
        IApplicationDbContext context,
        ICurrentUserService currentUser,
        IDateTimeService clock,
        IAppNotificationPublisher? publisher = null)
    {
        _context = context;
        _currentUser = currentUser;
        _clock = clock;
        _publisher = publisher;
    }

    public async Task<AssignmentDto> Handle(UpdateAssignmentCommand request, CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(_context, _currentUser, cancellationToken);
        var assignment = await _context.Assignments
            .Include(item => item.Class)
            .Include(item => item.SkillArea)
            .Include(item => item.Session)
            .Include(item => item.Exercise)
            .SingleOrDefaultAsync(item => item.Id == request.AssignmentId, cancellationToken);

        if (assignment is null)
        {
            throw new NotFoundException(nameof(Assignment), request.AssignmentId);
        }

        AssignmentAccess.RequireAssignedMentor(actor, assignment.Class.MentorId);

        if (assignment.Status is not (AssignmentStatus.Draft or AssignmentStatus.Published or AssignmentStatus.PastDue))
        {
            throw new ConflictException("Reopen the closed assignment before editing its details.");
        }

        if (assignment.UpdatedAt != request.ExpectedUpdatedAt)
        {
            throw new ConflictException("The assignment was changed by another request. Refresh and try again.");
        }

        var now = new DateTimeOffset(DateTime.SpecifyKind(_clock.UtcNow, DateTimeKind.Utc));
        if (assignment.Status != AssignmentStatus.Draft)
        {
            if (request.SkillAreaId != assignment.SkillAreaId
                || request.MaxScore != assignment.MaxScore
                || request.AllowLateSubmission != assignment.AllowLateSubmission
                || request.LatePenaltyPercent != assignment.LatePenaltyPercent
                || request.AllowResubmission != assignment.AllowResubmission
                || request.MaxResubmissionCount != assignment.MaxResubmissionCount
                || request.MaxSubmissionFiles != assignment.MaxSubmissionFiles
                || request.ShowScoreImmediately != assignment.ShowScoreImmediately
                || request.ShowFeedbackImmediately != assignment.ShowFeedbackImmediately
                || (request.ClearSession && assignment.SessionId.HasValue)
                || (request.SessionId.HasValue && request.SessionId != assignment.SessionId))
            {
                throw new ConflictException("Published assignments only allow changes to the title, instructions, and deadline. Grading and submission settings are locked.");
            }
            if (request.Deadline != assignment.Deadline && request.Deadline <= now)
            {
                throw new ConflictException("The new deadline must be in the future.");
            }
        }

        var skillArea = await _context.SkillAreas
            .AsNoTracking()
            .Where(item => item.Id == request.SkillAreaId)
            .Select(item => new { item.Id, item.Name })
            .SingleOrDefaultAsync(cancellationToken);

        if (skillArea is null)
        {
            throw new NotFoundException(nameof(SkillArea), request.SkillAreaId);
        }

        string? sessionTitle = assignment.Session?.Title;
        if (request.ClearSession)
        {
            assignment.SessionId = null;
            sessionTitle = null;
        }
        else if (request.SessionId.HasValue)
        {
            var session = await _context.Sessions
                .AsNoTracking()
                .Where(item => item.Id == request.SessionId.Value && item.ClassId == assignment.ClassId)
                .Select(item => new { item.Id, item.Title, item.Status })
                .SingleOrDefaultAsync(cancellationToken);

            if (session is null)
            {
                throw new NotFoundException(nameof(Session), request.SessionId.Value);
            }

            if (session.Status == SessionStatus.Cancelled) throw new ConflictException("Assignments cannot be linked to a cancelled session.");

            assignment.SessionId = request.SessionId.Value;
            sessionTitle = session.Title;
        }

        var newTitle = request.Title.Trim();
        var newInstructions = string.IsNullOrWhiteSpace(request.Instructions) ? null : request.Instructions.Trim();
        // Students already working on a published assignment are told when what they read changes.
        var studentsMustKnow = assignment.Status is AssignmentStatus.Published or AssignmentStatus.PastDue
            && (newTitle != assignment.Title
                || newInstructions != assignment.Instructions
                || request.Deadline.ToUniversalTime() != assignment.Deadline);

        assignment.Title = newTitle;
        assignment.Instructions = newInstructions;
        assignment.SkillAreaId = request.SkillAreaId;
        assignment.Deadline = request.Deadline.ToUniversalTime();
        assignment.MaxScore = request.MaxScore;
        assignment.AllowLateSubmission = request.AllowLateSubmission;
        assignment.LatePenaltyPercent = request.LatePenaltyPercent;
        assignment.AllowResubmission = request.AllowResubmission;
        assignment.MaxResubmissionCount = request.MaxResubmissionCount;
        assignment.MaxSubmissionFiles = request.MaxSubmissionFiles;
        assignment.ShowScoreImmediately = request.ShowScoreImmediately;
        assignment.ShowFeedbackImmediately = request.ShowFeedbackImmediately;

        if (studentsMustKnow && _publisher is not null)
        {
            var studentIds = await _context.Enrollments
                .AsNoTracking()
                .Where(item => item.ClassId == assignment.ClassId && item.Status == EnrollmentStatus.Active)
                .Select(item => item.StudentId)
                .ToListAsync(cancellationToken);
            if (studentIds.Count > 0)
            {
                _publisher.EnqueueMany(
                    studentIds,
                    NotificationType.NewAssignment,
                    "Bài tập đã được cập nhật",
                    assignment.Title,
                    $"/student/assignments/{assignment.Id}");
            }
        }

        try
        {
            await _context.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateConcurrencyException exception)
        {
            throw new ConflictException("The assignment was changed by another request. Refresh and try again.", exception);
        }

        return AssignmentMapping.ToDto(assignment, assignment.Class.Name, skillArea.Name, now, sessionTitle);
    }
}
