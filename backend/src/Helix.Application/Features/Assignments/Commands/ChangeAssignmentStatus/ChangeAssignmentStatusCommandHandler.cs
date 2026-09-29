using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Assignments.DTOs;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Assignments.Commands.ChangeAssignmentStatus;

public class ChangeAssignmentStatusCommandHandler : IRequestHandler<ChangeAssignmentStatusCommand, AssignmentDto>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;
    private readonly IDateTimeService _clock;

    public ChangeAssignmentStatusCommandHandler(
        IApplicationDbContext context,
        ICurrentUserService currentUser,
        IDateTimeService clock)
    {
        _context = context;
        _currentUser = currentUser;
        _clock = clock;
    }

    public async Task<AssignmentDto> Handle(ChangeAssignmentStatusCommand request, CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(_context, _currentUser, cancellationToken);
        var assignment = await _context.Assignments
            .Include(item => item.Class)
            .Include(item => item.SkillArea)
            .Include(item => item.Exercise)
            .SingleOrDefaultAsync(item => item.Id == request.AssignmentId, cancellationToken);

        if (assignment is null)
        {
            throw new NotFoundException(nameof(Assignment), request.AssignmentId);
        }

        AssignmentAccess.RequireAssignedMentor(actor, assignment.Class.MentorId);

        if (assignment.UpdatedAt != request.ExpectedUpdatedAt)
        {
            throw new ConflictException("The assignment was changed by another request. Refresh and try again.");
        }

        var validTransition = request.Status switch
        {
            AssignmentStatus.Published => assignment.Status == AssignmentStatus.Draft,
            AssignmentStatus.Closed => assignment.Status is AssignmentStatus.Published or AssignmentStatus.PastDue,
            _ => false
        };

        if (!validTransition)
        {
            throw new ConflictException($"Assignment cannot transition from {assignment.Status} to {request.Status}.");
        }

        var now = UtcNow(_clock);
        if (request.Status == AssignmentStatus.Published && assignment.Exercise is { } exercise)
        {
            var errors = Helix.Application.Features.Exercises.ExerciseRules.PublicationErrors(
                Helix.Application.Features.Exercises.ExerciseJson.Draft(exercise.DraftJson),
                Helix.Application.Features.Exercises.ExerciseJson.Pages(exercise.PagesJson).Count, assignment.MaxScore);
            if (exercise.Status != "approved" || exercise.ApprovedAt is null || errors.Count > 0)
                throw new ConflictException("Review and approve the imported exercise before publishing the assignment.");
        }
        if (request.Status == AssignmentStatus.Published
            && (string.IsNullOrWhiteSpace(assignment.Title)
                || assignment.Deadline <= now
                || assignment.MaxScore <= 0))
        {
            throw new ConflictException("The assignment must be complete and have a future deadline before it can be published.");
        }

        assignment.Status = request.Status;

        if (request.Status == AssignmentStatus.Published)
        {
            var studentIds = await _context.Enrollments
                .AsNoTracking()
                .Where(item => item.ClassId == assignment.ClassId && item.Status == EnrollmentStatus.Active)
                .Select(item => item.StudentId)
                .ToListAsync(cancellationToken);
            foreach (var studentId in studentIds)
            {
                _context.Notifications.Add(new Notification
                {
                    UserId = studentId,
                    Type = NotificationType.NewAssignment,
                    Title = "Bài tập mới",
                    Content = assignment.Title,
                    LinkUrl = $"/student/assignments/{assignment.Id}",
                    CreatedAt = now
                });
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

        return AssignmentMapping.ToDto(
            assignment,
            assignment.Class.Name,
            assignment.SkillArea.Name,
            UtcNow(_clock));
    }

    private static DateTimeOffset UtcNow(IDateTimeService clock) =>
        new(DateTime.SpecifyKind(clock.UtcNow, DateTimeKind.Utc));
}
