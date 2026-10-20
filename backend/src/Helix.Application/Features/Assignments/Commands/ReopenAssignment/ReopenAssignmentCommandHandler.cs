using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Assignments.DTOs;
using Helix.Application.Features.Exercises;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Assignments.Commands.ReopenAssignment;

public class ReopenAssignmentCommandHandler : IRequestHandler<ReopenAssignmentCommand, AssignmentDto>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;
    private readonly IDateTimeService _clock;
    private readonly INotificationRealtimeService _realtimeService;

    public ReopenAssignmentCommandHandler(
        IApplicationDbContext context,
        ICurrentUserService currentUser,
        IDateTimeService clock,
        INotificationRealtimeService realtimeService)
    {
        _context = context;
        _currentUser = currentUser;
        _clock = clock;
        _realtimeService = realtimeService;
    }

    public async Task<AssignmentDto> Handle(ReopenAssignmentCommand request, CancellationToken cancellationToken)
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
        var now = new DateTimeOffset(DateTime.SpecifyKind(_clock.UtcNow, DateTimeKind.Utc));
        if (assignment.Status == AssignmentStatus.Draft
            || assignment.Status == AssignmentStatus.Published && now < assignment.Deadline)
        {
            throw new ConflictException("Only a closed or past-due assignment can be reopened.");
        }

        if (request.NewDeadline <= now)
        {
            throw new ConflictException("The new deadline must be in the future.");
        }

        if (assignment.UpdatedAt != request.ExpectedUpdatedAt)
        {
            throw new ConflictException("The assignment changed. Refresh and try again.");
        }

        if (assignment.Exercise is { } exercise &&
            (exercise.Status != "approved" || exercise.ApprovedAt is null ||
             ExerciseRules.PublicationErrors(ExerciseJson.Draft(exercise.DraftJson),
                 ExerciseJson.Pages(exercise.PagesJson).Count, assignment.MaxScore).Count > 0))
        {
            throw new ConflictException("Only an approved, valid exercise can be reopened. Review it before publishing.");
        }

        assignment.Deadline = request.NewDeadline.ToUniversalTime();
        assignment.Status = AssignmentStatus.Published;
        var studentIds = await _context.Enrollments.AsNoTracking()
            .Where(item => item.ClassId == assignment.ClassId && item.Status == EnrollmentStatus.Active)
            .Select(item => item.StudentId)
            .ToListAsync(cancellationToken);
        foreach (var studentId in studentIds)
        {
            _context.Notifications.Add(new Notification
            {
                UserId = studentId,
                Type = NotificationType.DeadlineReminder,
                Title = "Bài tập đã được mở lại",
                Content = assignment.Title,
                LinkUrl = $"/student/assignments/{assignment.Id}",
                CreatedAt = now
            });
        }

        try
        {
            await _context.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateConcurrencyException exception)
        {
            throw new ConflictException("The assignment changed. Refresh and try again.", exception);
        }

        if (studentIds.Count > 0)
        {
            await _realtimeService.PushNotificationsAsync(studentIds, new Helix.Application.Features.Notifications.DTOs.NotificationDto
            {
                Type = NotificationType.DeadlineReminder,
                Title = "Bài tập đã được mở lại",
                Content = assignment.Title,
                LinkUrl = $"/student/assignments/{assignment.Id}",
                CreatedAt = now,
                IsRead = false
            }, cancellationToken);
        }

        return AssignmentMapping.ToDto(assignment, assignment.Class.Name, assignment.SkillArea.Name, now);
    }
}
