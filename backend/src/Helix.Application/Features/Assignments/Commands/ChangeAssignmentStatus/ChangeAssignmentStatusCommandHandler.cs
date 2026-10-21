using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Assignments.DTOs;
using Helix.Application.Features.Exercises;
using Helix.Application.Features.Exercises.Commands.SaveExercise;
using Helix.Application.Features.Files;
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
    private readonly IMediator _mediator;
    private readonly INotificationRealtimeService _realtimeService;
    private readonly IFileStorageService _storage;

    public ChangeAssignmentStatusCommandHandler(
        IApplicationDbContext context,
        ICurrentUserService currentUser,
        IDateTimeService clock,
        IMediator mediator,
        INotificationRealtimeService realtimeService,
        IFileStorageService storage)
    {
        _context = context;
        _currentUser = currentUser;
        _clock = clock;
        _mediator = mediator;
        _realtimeService = realtimeService;
        _storage = storage;
    }

    public async Task<AssignmentDto> Handle(ChangeAssignmentStatusCommand request, CancellationToken cancellationToken)
    {
        var studentIds = new List<long>();
        var createdImages = new HashSet<string>(StringComparer.Ordinal);
        AssignmentDto result = null!;
        try
        {
            if (request.Status is AssignmentStatus.Draft or AssignmentStatus.Published)
            {
                // Approval may save through a nested command. Its changes and publication
                // must commit together, under the same parent lock as draft revision.
                await _context.ExecuteAssignmentRevisionAsync(request.AssignmentId,
                    async token => result = await ChangeAsync(request, studentIds, createdImages, token), cancellationToken);
            }
            else
            {
                result = await ChangeAsync(request, studentIds, createdImages, cancellationToken);
            }
        }
        catch
        {
            // Old image cleanup is transactional; only newly generated crops belong
            // to this failed publication. Never delete the previously saved images.
            await FileStorageCleanup.DeleteBestEffortAsync(_storage, createdImages);
            throw;
        }

        // Realtime delivery must not announce a publication before its transaction commits.
        if (studentIds.Count > 0)
        {
            await _realtimeService.PushNotificationsAsync(studentIds, new Helix.Application.Features.Notifications.DTOs.NotificationDto
            {
                Type = NotificationType.NewAssignment,
                Title = "Bài tập mới",
                Content = result.Title,
                LinkUrl = $"/student/assignments/{request.AssignmentId}",
                CreatedAt = UtcNow(_clock),
                IsRead = false
            }, cancellationToken);
        }
        return result;
    }

    private async Task<AssignmentDto> ChangeAsync(ChangeAssignmentStatusCommand request,
        List<long> studentIds, HashSet<string> createdImages, CancellationToken cancellationToken)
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
            AssignmentStatus.Draft => assignment.Status == AssignmentStatus.Published && !await _context.Submissions.AnyAsync(s => s.AssignmentId == assignment.Id, cancellationToken),
            AssignmentStatus.Closed => assignment.Status is AssignmentStatus.Published or AssignmentStatus.PastDue,
            _ => false
        };

        if (!validTransition)
        {
            throw new ConflictException($"Assignment cannot transition from {assignment.Status} to {request.Status}.");
        }

        var now = UtcNow(_clock);
        if (request.Status == AssignmentStatus.Published
            && (string.IsNullOrWhiteSpace(assignment.Title)
                || assignment.Deadline <= now
                || assignment.MaxScore <= 0))
        {
            throw new ConflictException("The assignment needs a title, a score and a future deadline before publishing.");
        }
        if (request.Status == AssignmentStatus.Published && assignment.Exercise is { } exercise)
        {
            if (exercise.Status == "review")
            {
                var previousImages = exercise.QuestionImagesJson is null ? []
                    : ExerciseJson.Read<Dictionary<string, string>>(exercise.QuestionImagesJson).Values.ToHashSet(StringComparer.Ordinal);
                // Reuse the approval checks/cropping, inside the caller's transaction.
                await _mediator.Send(new SaveExerciseCommand(assignment.Id, exercise.UpdatedAt,
                    ExerciseJson.Draft(exercise.DraftJson), true), cancellationToken);
                if (exercise.QuestionImagesJson is not null)
                    createdImages.UnionWith(ExerciseJson.Read<Dictionary<string, string>>(exercise.QuestionImagesJson)
                        .Values.Where(key => !previousImages.Contains(key)));
            }
            var errors = ExerciseRules.PublicationErrors(ExerciseJson.Draft(exercise.DraftJson),
                ExerciseJson.Pages(exercise.PagesJson).Count, assignment.MaxScore);
            if (exercise.Status != "approved" || exercise.ApprovedAt is null || errors.Count > 0)
                throw new ConflictException("Finish importing the exercise and provide valid questions and answers before publishing.");
        }
        assignment.Status = request.Status;

        if (request.Status == AssignmentStatus.Published)
        {
            studentIds.AddRange(await _context.Enrollments
                .AsNoTracking()
                .Where(item => item.ClassId == assignment.ClassId && item.Status == EnrollmentStatus.Active)
                .Select(item => item.StudentId)
                .ToListAsync(cancellationToken));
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
