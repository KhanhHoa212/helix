using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Enrollments.DTOs;
using Helix.Application.Features.Classes.Common;
using Helix.Application.Features.Notifications;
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
    private readonly IAppNotificationPublisher _publisher;
    private readonly IAppUrlService? _urlService;
    private readonly IOutboxEmailProcessor? _outboxProcessor;

    public EnrollBatchStudentsCommandHandler(
        IApplicationDbContext context,
        ICurrentUserService currentUser,
        IDateTimeService clock,
        IAuditScope auditScope,
        IAppNotificationPublisher publisher,
        IAppUrlService? urlService = null,
        IOutboxEmailProcessor? outboxProcessor = null)
    {
        _context = context;
        _currentUser = currentUser;
        _clock = clock;
        _auditScope = auditScope;
        _publisher = publisher;
        _urlService = urlService;
        _outboxProcessor = outboxProcessor;
    }

    public async Task<BatchEnrollmentResultDto> Handle(EnrollBatchStudentsCommand request, CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(_context, _currentUser, cancellationToken);
        if (actor.Role is not (UserRole.Coordinator or UserRole.Admin))
            throw new ForbiddenAccessException("Only academic administrators may enroll students.");
        BatchEnrollmentResultDto? result = null;
        await _context.ExecuteClassEnrollmentAsync(actor.Id, request.ClassId, request.ClassId,
            async token => result = await EnrollLockedAsync(request, token), cancellationToken);
        if (result is null) throw new InvalidOperationException("The enrollment transaction did not execute.");

        // Realtime delivery and email must not announce enrollments before the transaction commits.
        if (result.EnrolledCount > 0)
        {
            await _publisher.DispatchQueuedRealtimeAsync(cancellationToken);
            _outboxProcessor?.Trigger();
        }

        return result;
    }

    private async Task<BatchEnrollmentResultDto> EnrollLockedAsync(EnrollBatchStudentsCommand request, CancellationToken cancellationToken)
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
                .ThenInclude(c => c.Program)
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
        AcademicDeliveryPolicy.RequireOpenCourse(targetClass.Course.Status, targetClass.Course.Program.Status);

        var plan = await BatchEnrollmentPlan.BuildAsync(_context, batch, targetClass, request.StudentUserIds, cancellationToken);
        if (request.ExpectedPreviewVersion is not null && request.ExpectedPreviewVersion != plan.Version)
            throw new ConflictException("Enrollment candidates or class occupancy changed. Refresh the preview and confirm again.");
        if (plan.Candidates.Count == 0)
            throw new ValidationException("StudentUserIds", "No valid student accounts found in this batch to enroll.");
        var studentsToEnroll = plan.ToEnroll;
        var alreadyEnrolledCount = plan.AlreadyEnrolled;
        var currentActiveCount = plan.ActiveCount;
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
            // A return to this class starts a new enrollment period. Reusing a
            // closed row would erase its withdrawal/transfer history.
            _context.Enrollments.Add(new Enrollment
            {
                StudentId = studentId,
                ClassId = targetClass.Id,
                Status = EnrollmentStatus.Active,
                EnrolledAt = now
            });

            newlyEnrolledCount++;
        }

        if (studentsToEnroll.Count > 0)
        {
            // Same wording as the review flow: in-app notifications are stored as text.
            _publisher.EnqueueMany(
                studentsToEnroll,
                NotificationType.Enrollment,
                $"Đã xếp vào lớp {targetClass.Name}",
                $"Bạn đã được xếp vào lớp học {targetClass.Name} ({targetClass.Course.Name}).",
                "/student/courses");

            // Active accounts also get an email; Pending ones already received their activation email.
            if (_urlService is not null)
            {
                var recipients = await _context.Users.AsNoTracking()
                    .Where(u => studentsToEnroll.Contains(u.Id) && u.Status == UserStatus.Active)
                    .Select(u => new { u.Email, u.FullName })
                    .ToListAsync(cancellationToken);
                var loginUrl = _urlService.GetLoginUrl();
                foreach (var recipient in recipients)
                {
                    var (subject, body) = EmailTemplates.StudentEnrolledInClass(
                        recipient.FullName, targetClass.Name, targetClass.Course.Name, loginUrl);
                    _context.OutboxEmailJobs.Add(new OutboxEmailJob
                    {
                        ToEmail = recipient.Email,
                        Subject = subject,
                        Body = body,
                        Status = OutboxEmailStatus.Pending,
                        CreatedAt = now,
                        UpdatedAt = now
                    });
                }
            }
        }

        _auditScope.Enrich(targetClass.Id.ToString(), $"Enrolled {newlyEnrolledCount} students from batch #{batch.Id} into class #{targetClass.Id} ({targetClass.Name}). Already enrolled: {alreadyEnrolledCount}.");

        await _context.SaveChangesAsync(cancellationToken);


        var totalActiveInClass = currentActiveCount + newlyEnrolledCount;

        return new BatchEnrollmentResultDto(
            batch.Id,
            targetClass.Id,
            targetClass.Name,
            newlyEnrolledCount,
            alreadyEnrolledCount,
            totalActiveInClass,
            targetClass.Capacity);
    }
}
