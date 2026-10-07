using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Enrollments.DTOs;
using Helix.Application.Features.Notifications.DTOs;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Enrollments.Commands.EnrollBatchStudents;

public class EnrollBatchStudentsCommandHandler : IRequestHandler<EnrollBatchStudentsCommand, BatchEnrollmentResultDto>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;
    private readonly IDateTimeService _clock;
    private readonly IAuditScope _auditScope;

    private readonly INotificationRealtimeService? _realtimeService;

    public EnrollBatchStudentsCommandHandler(
        IApplicationDbContext context,
        ICurrentUserService currentUser,
        IDateTimeService clock,
        IAuditScope auditScope,
        INotificationRealtimeService? realtimeService = null)
    {
        _context = context;
        _currentUser = currentUser;
        _clock = clock;
        _auditScope = auditScope;
        _realtimeService = realtimeService;
    }

    public async Task<BatchEnrollmentResultDto> Handle(EnrollBatchStudentsCommand request, CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(_context, _currentUser, cancellationToken);
        if (actor.Role is not (UserRole.Coordinator or UserRole.Admin))
            throw new ForbiddenAccessException("Only academic administrators may enroll students.");
        EnrollmentOutcome? result = null;
        await _context.ExecuteClassEnrollmentAsync(actor.Id, request.ClassId, request.ClassId,
            async token => result = await EnrollLockedAsync(request, token), cancellationToken);
        if (result is null) throw new InvalidOperationException("The enrollment transaction did not execute.");
        if (_realtimeService is not null && result.Recipients.Count > 0)
            await _realtimeService.PushNotificationsAsync(result.Recipients, result.Notification, cancellationToken);
        return result.Result;
    }

    private async Task<EnrollmentOutcome> EnrollLockedAsync(EnrollBatchStudentsCommand request, CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(_context, _currentUser, cancellationToken);
        if (actor.Role != UserRole.Coordinator && actor.Role != UserRole.Admin)
        {
            throw new ForbiddenAccessException("Only Coordinators and Administrators can enroll students into classes.");
        }

        var batch = await _context.ImportBatches
            .Include(b => b.Rows)
            .FirstOrDefaultAsync(b => b.Id == request.BatchId, cancellationToken);

        if (batch == null)
        {
            throw new NotFoundException(nameof(ImportBatch), request.BatchId);
        }

        if (batch.Status != ImportBatchStatus.Approved)
        {
            throw new ConflictException($"Batch #{batch.Id} is in status '{batch.Status}'. Only approved batches can have students enrolled into classes.");
        }

        var targetClass = await _context.Classes
            .Include(c => c.Course)
            .Include(c => c.Enrollments)
            .FirstOrDefaultAsync(c => c.Id == request.ClassId, cancellationToken);

        if (targetClass == null)
        {
            throw new NotFoundException(nameof(Class), request.ClassId);
        }

        if (targetClass.Status == ClassStatus.Archived || targetClass.Status == ClassStatus.Completed)
        {
            throw new ConflictException($"Cannot enroll students into a class with status '{targetClass.Status}'.");
        }

        // Collect student IDs for rows in the batch
        var candidateStudentIds = new HashSet<long>();
        var missingRowEmails = new List<string>();

        foreach (var row in batch.Rows)
        {
            if (row.CreatedUserId.HasValue)
            {
                candidateStudentIds.Add(row.CreatedUserId.Value);
            }
            else
            {
                missingRowEmails.Add(row.Email.ToLower());
            }
        }

        if (missingRowEmails.Count > 0)
        {
            var existingUsers = await _context.Users
                .AsNoTracking()
                .Where(u => missingRowEmails.Contains(u.Email.ToLower()) && u.Role == UserRole.Student)
                .Select(u => u.Id)
                .ToListAsync(cancellationToken);

            foreach (var id in existingUsers)
            {
                candidateStudentIds.Add(id);
            }
        }

        // If specific student IDs were requested, filter to that subset
        if (request.StudentUserIds != null && request.StudentUserIds.Count > 0)
        {
            candidateStudentIds.IntersectWith(request.StudentUserIds);
        }

        if (candidateStudentIds.Count == 0)
        {
            throw new ValidationException("StudentUserIds", "No valid student accounts found in this batch to enroll.");
        }

        // Check active enrollments in target class
        var existingClassEnrollments = targetClass.Enrollments.ToList();
        var activeEnrollmentStudentIds = existingClassEnrollments
            .Where(e => e.Status == EnrollmentStatus.Active)
            .Select(e => e.StudentId)
            .ToHashSet();

        var studentsToEnroll = candidateStudentIds
            .Where(id => !activeEnrollmentStudentIds.Contains(id))
            .ToList();

        var alreadyEnrolledCount = candidateStudentIds.Count - studentsToEnroll.Count;

        // Capacity check (BR-08/BR-10)
        var currentActiveCount = activeEnrollmentStudentIds.Count;
        var remainingCapacity = targetClass.Capacity - currentActiveCount;

        if (studentsToEnroll.Count > remainingCapacity)
        {
            throw new ConflictException(
                $"Class '{targetClass.Name}' capacity exceeded. Capacity is {targetClass.Capacity}, currently has {currentActiveCount} active students. " +
                $"Attempted to enroll {studentsToEnroll.Count} more students, but only {remainingCapacity} seats are remaining.");
        }

        var now = new DateTimeOffset(_clock.UtcNow);
        var newlyEnrolledCount = 0;

        foreach (var studentId in studentsToEnroll)
        {
            var existingEnrollment = existingClassEnrollments.FirstOrDefault(e => e.StudentId == studentId);
            if (existingEnrollment != null)
            {
                existingEnrollment.Status = EnrollmentStatus.Active;
                existingEnrollment.EnrolledAt = now;
                existingEnrollment.UnenrolledAt = null;
                existingEnrollment.TransferredToClassId = null;
            }
            else
            {
                var newEnrollment = new Enrollment
                {
                    StudentId = studentId,
                    ClassId = targetClass.Id,
                    Status = EnrollmentStatus.Active,
                    EnrolledAt = now
                };
                _context.Enrollments.Add(newEnrollment);
            }

            _context.Notifications.Add(new Notification
            {
                UserId = studentId,
                Type = NotificationType.Enrollment,
                Title = $"Enrolled in {targetClass.Name}",
                Content = $"You have been enrolled in class {targetClass.Name} ({targetClass.Course.Name}).",
                CreatedAt = now,
                IsRead = false
            });

            newlyEnrolledCount++;
        }

        _auditScope.Enrich(targetClass.Id.ToString(), $"Enrolled {newlyEnrolledCount} students from batch #{batch.Id} into class #{targetClass.Id} ({targetClass.Name}). Already enrolled: {alreadyEnrolledCount}.");

        await _context.SaveChangesAsync(cancellationToken);

        var notificationDto = new NotificationDto
        {
            Type = NotificationType.Enrollment,
            Title = $"Enrolled in {targetClass.Name}",
            Content = $"You have been enrolled in class {targetClass.Name} ({targetClass.Course.Name}).",
            LinkUrl = $"/student/courses/{targetClass.CourseId}",
            CreatedAt = now,
            IsRead = false
        };

        var totalActiveInClass = currentActiveCount + newlyEnrolledCount;

        return new EnrollmentOutcome(new BatchEnrollmentResultDto(
            batch.Id,
            targetClass.Id,
            targetClass.Name,
            newlyEnrolledCount,
            alreadyEnrolledCount,
            totalActiveInClass,
            targetClass.Capacity
        ), studentsToEnroll, notificationDto);
    }

    private sealed record EnrollmentOutcome(BatchEnrollmentResultDto Result, List<long> Recipients,
        NotificationDto Notification);
}
