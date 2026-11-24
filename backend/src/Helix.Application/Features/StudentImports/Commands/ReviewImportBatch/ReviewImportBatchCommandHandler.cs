using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Classes.Common;
using Helix.Application.Features.Notifications;
using Helix.Application.Features.StudentImports.DTOs;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using ValidationException = Helix.Application.Common.Exceptions.ValidationException;

namespace Helix.Application.Features.StudentImports.Commands.ReviewImportBatch;

public class ReviewImportBatchCommandHandler : IRequestHandler<ReviewImportBatchCommand, ImportBatchDetailDto>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;
    private readonly IDateTimeService _clock;
    private readonly IAuditScope _auditScope;
    private readonly IAppUrlService _urlService;
    private readonly IOutboxEmailProcessor _outboxProcessor;
    private readonly IAppNotificationPublisher _publisher;
    private readonly ILogger<ReviewImportBatchCommandHandler> _logger;

    // Same text the submit step records for students who are already in the class.
    private const string AlreadyEnrolledReason = "Học viên đã tham gia lớp học này.";

    public ReviewImportBatchCommandHandler(
        IApplicationDbContext context,
        ICurrentUserService currentUser,
        IDateTimeService clock,
        IAuditScope auditScope,
        IAppUrlService urlService,
        IOutboxEmailProcessor outboxProcessor,
        IAppNotificationPublisher publisher,
        ILogger<ReviewImportBatchCommandHandler> logger)
    {
        _context = context;
        _currentUser = currentUser;
        _clock = clock;
        _auditScope = auditScope;
        _urlService = urlService;
        _outboxProcessor = outboxProcessor;
        _publisher = publisher;
        _logger = logger;
    }

    public async Task<ImportBatchDetailDto> Handle(ReviewImportBatchCommand request, CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(_context, _currentUser, cancellationToken);
        StudentImportAccess.RequireReviewer(actor);

        var batch = await _context.ImportBatches
            .Include(b => b.Rows)
            .Include(b => b.SubmittedBy)
            .FirstOrDefaultAsync(b => b.Id == request.BatchId, cancellationToken)
            ?? throw new NotFoundException(nameof(ImportBatch), request.BatchId, "IMPORT_BATCH_NOT_FOUND");

        if (batch.Status != ImportBatchStatus.Pending || batch.UpdatedAt != request.ExpectedUpdatedAt)
        {
            throw new ConflictException("The batch has already been reviewed or changed. Refresh and try again.", "IMPORT_CHANGED");
        }

        // P1: ClassId is mandatory for review
        if (!batch.ClassId.HasValue || batch.ClassId.Value <= 0)
        {
            throw new ConflictException("The batch does not have an assigned target class and cannot be reviewed.", "IMPORT_CLASS_REQUIRED");
        }

        var targetClassId = batch.ClassId.Value;

        // Validate that all decision row IDs belong to this batch
        var batchRowIds = batch.Rows.Select(r => r.Id).ToHashSet();
        var invalidRowIds = request.RowDecisions.Where(d => !batchRowIds.Contains(d.RowId)).Select(d => d.RowId).ToList();
        if (invalidRowIds.Count > 0)
        {
            throw new ValidationException(nameof(request.RowDecisions), $"Review decisions contain row IDs that do not belong to this batch: {string.Join(", ", invalidRowIds)}.", "IMPORT_ROW_NOT_IN_BATCH");
        }

        var decisionsByRowId = request.RowDecisions.ToDictionary(d => d.RowId);
        var pendingRows = batch.Rows.Where(r => r.ReviewStatus == ImportRowReviewStatus.Pending).ToList();
        var newlyAcceptedRows = pendingRows.Where(r => decisionsByRowId.TryGetValue(r.Id, out var d) && d.Accept).ToList();

        var now = new DateTimeOffset(_clock.UtcNow);
        var outboxJobs = new List<OutboxEmailJob>();
        var newlyEnrolledStudentIds = new List<long>();
        var acceptedCount = 0;
        var rejectedCount = 0;
        var alreadyEnrolledCount = 0;
        var removedAccountCount = 0;
        Class? targetClass = null;

        try
        {
            // P1: Serialize capacity check and enrollment creation with class enrollment lock
            await _context.ExecuteClassEnrollmentAsync(actor.Id, targetClassId, targetClassId, async transactionToken =>
            {
                targetClass = await _context.Classes
                    .Include(c => c.Course).ThenInclude(c => c.Program)
                    .Include(c => c.Mentor)
                    .Include(c => c.Enrollments)
                    .FirstOrDefaultAsync(c => c.Id == targetClassId, transactionToken)
                    ?? throw new NotFoundException(nameof(Class), targetClassId, "IMPORT_CLASS_NOT_FOUND");

                if (targetClass.Status is ClassStatus.Completed or ClassStatus.Archived)
                    throw new ConflictException($"Cannot enroll students into a class with status '{targetClass.Status}'.", "IMPORT_CLASS_CLOSED");

                AcademicDeliveryPolicy.RequireOpenCourse(targetClass.Course.Status, targetClass.Course.Program.Status);

                // Accepting enrolls students, so the program must be published. Rejecting is
                // still allowed so batches sent to a Draft program earlier are not stuck.
                if (newlyAcceptedRows.Count > 0)
                    StudentImportAccess.RequirePublishedProgram(targetClass.Course.Program.Status);

                var activeEnrollments = targetClass.Enrollments.Where(e => e.Status == EnrollmentStatus.Active).ToList();
                var currentActiveCount = activeEnrollments.Count;
                var remainingCapacity = targetClass.Capacity - currentActiveCount;

                // A student can reach the target class after the list was submitted (a second list,
                // or a transfer). Accepting such a row must not enroll again (one active enrollment
                // per student and class), so it is skipped like the submit step does, and it does
                // not use a seat.
                var activeStudentIds = activeEnrollments.Select(e => e.StudentId).ToHashSet();
                var alreadyEnrolledRowIds = newlyAcceptedRows
                    .Where(r =>
                    {
                        var rowUserId = r.CreatedUserId ?? r.MatchedUserId;
                        return rowUserId.HasValue && activeStudentIds.Contains(rowUserId.Value);
                    })
                    .Select(r => r.Id)
                    .ToHashSet();
                var seatsNeeded = newlyAcceptedRows.Count - alreadyEnrolledRowIds.Count;

                if (seatsNeeded > remainingCapacity)
                {
                    throw new ConflictException(
                        $"Class '{targetClass.Name}' capacity exceeded. Capacity is {targetClass.Capacity}, currently has {currentActiveCount} active students. " +
                        $"Attempted to enroll {seatsNeeded} students, but only {remainingCapacity} seats are remaining.",
                        "CLASS_CAPACITY_EXCEEDED");
                }

                var userIds = pendingRows
                    .Select(r => r.CreatedUserId ?? r.MatchedUserId)
                    .Where(id => id.HasValue)
                    .Select(id => id!.Value)
                    .Distinct()
                    .OrderBy(id => id)
                    .ToArray();

                // P1: Lock user rows in stable ascending order (FOR UPDATE) to serialize concurrent
                // Pending -> Active transitions across different classes/batches.
                if (userIds.Length > 0)
                {
                    await _context.LockUsersAsync(userIds, transactionToken);
                }

                var usersById = userIds.Length > 0
                    ? await _context.Users.Where(u => userIds.Contains(u.Id)).ToDictionaryAsync(u => u.Id, transactionToken)
                    : new Dictionary<long, User>();

                // Populate navigation properties for in-memory mapping fallback
                foreach (var row in batch.Rows)
                {
                    var uid = row.CreatedUserId ?? row.MatchedUserId;
                    if (uid.HasValue && usersById.TryGetValue(uid.Value, out var u))
                    {
                        if (row.CreatedUserId.HasValue) row.CreatedUser = u;
                        if (row.MatchedUserId.HasValue) row.MatchedUser = u;
                    }
                }

                foreach (var row in pendingRows)
                {
                    var isAccepted = decisionsByRowId.TryGetValue(row.Id, out var decision) && decision.Accept;

                    if (isAccepted && alreadyEnrolledRowIds.Contains(row.Id))
                    {
                        // Already actively enrolled: leave the account and enrollments untouched,
                        // send no email or notification, and record the same outcome as at submit.
                        row.ReviewStatus = ImportRowReviewStatus.Skipped;
                        row.RejectionReason = AlreadyEnrolledReason;
                        row.ReviewedById = actor.Id;
                        row.ReviewedAt = now;
                        row.PendingEmail = null;
                        row.UpdatedAt = now;
                        alreadyEnrolledCount++;
                    }
                    else if (isAccepted)
                    {
                        var userId = row.CreatedUserId ?? row.MatchedUserId;
                        if (!userId.HasValue || !usersById.TryGetValue(userId.Value, out var user))
                        {
                            throw new InvalidOperationException($"Cannot find user for import row #{row.Id}.");
                        }

                        // If user is Inactive, Coordinator cannot reactivate (Admin only)
                        if (user.Status == UserStatus.Inactive)
                        {
                            throw new ForbiddenAccessException("Coordinator cannot reactivate an Inactive account. Admin reactivation is required.", "IMPORT_INACTIVE_USER");
                        }

                        var isModified = false;

                        // Name is always automatically updated to the latest import name (confirmed design rule)
                        if (!string.IsNullOrWhiteSpace(row.FullName) && row.FullName.Trim() != user.FullName)
                        {
                            user.FullName = row.FullName.Trim();
                            isModified = true;
                        }

                        // Q1: Phone update requires independent approval from Coordinator for existing accounts
                        if (row.MatchedUserId.HasValue && decision != null && decision.UpdatePhone && !string.IsNullOrWhiteSpace(row.Phone) && row.Phone.Trim() != user.Phone)
                        {
                            user.Phone = row.Phone.Trim();
                            isModified = true;
                        }

                        // Q2 & P1: Only transition from Pending to Active and generate 72h password setup token
                        // when the account is actually still Pending. Because of user row locking, only the first
                        // concurrent review will enter this block; subsequent reviews will see Active and not duplicate token/email.
                        if (user.Status == UserStatus.Pending)
                        {
                            user.Status = UserStatus.Active;
                            var (activationToken, activationTokenHash) = OneTimeToken.Create();
                            user.ActivationToken = activationTokenHash;
                            user.ActivationTokenExpiresAt = now.Add(OneTimeToken.ActivationLifetime);
                            isModified = true;

                            // The account is Active and enrolled now: Google sign-in works at once,
                            // the link only sets an optional password.
                            var (subject, body) = EmailTemplates.ImportedStudentAccountReady(
                                user.FullName,
                                user.Email,
                                _urlService.GetActivationUrl(activationToken),
                                className: targetClass.Name);

                            outboxJobs.Add(new OutboxEmailJob
                            {
                                ToEmail = user.Email,
                                Subject = subject,
                                Body = body,
                                ExpiresAt = user.ActivationTokenExpiresAt,
                                Status = OutboxEmailStatus.Pending,
                                CreatedAt = now,
                                UpdatedAt = now
                            });
                        }
                        else if (user.Status == UserStatus.Active)
                        {
                            // An existing account joins another class: tell the student by email too,
                            // not only in-app (they may not sign in until they know about the class).
                            var (subject, body) = EmailTemplates.StudentEnrolledInClass(
                                user.FullName,
                                targetClass.Name,
                                targetClass.Course?.Name,
                                _urlService.GetLoginUrl());
                            outboxJobs.Add(new OutboxEmailJob
                            {
                                ToEmail = user.Email,
                                Subject = subject,
                                Body = body,
                                Status = OutboxEmailStatus.Pending,
                                CreatedAt = now,
                                UpdatedAt = now
                            });
                        }

                        if (isModified)
                        {
                            user.UpdatedAt = now;
                        }

                        // Create class enrollment
                        var enrollment = new Enrollment
                        {
                            StudentId = user.Id,
                            ClassId = targetClass.Id,
                            Status = EnrollmentStatus.Active,
                            EnrolledAt = now
                        };
                        _context.Enrollments.Add(enrollment);
                        newlyEnrolledStudentIds.Add(user.Id);

                        row.ReviewStatus = ImportRowReviewStatus.Accepted;
                        row.ReviewedById = actor.Id;
                        row.ReviewedAt = now;
                        row.Enrollment = enrollment;
                        row.PendingEmail = null;
                        row.UpdatedAt = now;
                        acceptedCount++;
                    }
                    else
                    {
                        // Q3: Any Pending row not selected for acceptance is considered rejected
                        var rejectionReason = (decision != null && !string.IsNullOrWhiteSpace(decision.RejectionReason))
                            ? decision.RejectionReason.Trim()
                            : (!string.IsNullOrWhiteSpace(request.DefaultRejectionReason) ? request.DefaultRejectionReason.Trim() : "Rejected by coordinator");

                        row.ReviewStatus = ImportRowReviewStatus.Rejected;
                        row.RejectionReason = rejectionReason;
                        row.ReviewedById = actor.Id;
                        row.ReviewedAt = now;
                        row.PendingEmail = null; // release email reservation
                        row.UpdatedAt = now;
                        rejectedCount++;
                    }
                }

                // Check if all rows in the batch are now reviewed
                var remainingPending = batch.Rows.Count(r => r.ReviewStatus == ImportRowReviewStatus.Pending);
                if (remainingPending == 0)
                {
                    var totalAccepted = batch.Rows.Count(r => r.ReviewStatus == ImportRowReviewStatus.Accepted);
                    if (totalAccepted > 0)
                    {
                        batch.Status = ImportBatchStatus.Approved;
                        batch.RejectionReason = null;
                    }
                    else
                    {
                        batch.Status = ImportBatchStatus.Rejected;

                        // Constraint ck_import_batches_review requires a non-empty rejection_reason when status = 'rejected'
                        var batchRejectionReason = !string.IsNullOrWhiteSpace(request.DefaultRejectionReason)
                            ? request.DefaultRejectionReason.Trim()
                            : null;

                        if (string.IsNullOrWhiteSpace(batchRejectionReason))
                        {
                            var distinctRowReasons = batch.Rows
                                .Where(r => !string.IsNullOrWhiteSpace(r.RejectionReason))
                                .Select(r => r.RejectionReason!.Trim())
                                .Distinct()
                                .ToList();

                            if (distinctRowReasons.Count > 0)
                            {
                                batchRejectionReason = string.Join("; ", distinctRowReasons);
                                if (batchRejectionReason.Length > 500)
                                {
                                    batchRejectionReason = batchRejectionReason[..497] + "...";
                                }
                            }
                        }

                        if (string.IsNullOrWhiteSpace(batchRejectionReason))
                        {
                            batchRejectionReason = "All students in this batch were rejected during review.";
                        }

                        batch.RejectionReason = batchRejectionReason;
                    }

                    batch.ReviewedById = actor.Id;
                    batch.ReviewedAt = now;
                    batch.UpdatedAt = now;
                }

                if (outboxJobs.Count > 0)
                {
                    _context.OutboxEmailJobs.AddRange(outboxJobs);
                }

                // Decided exception to BR-41: a Pending account this import created for a rejected row
                // was never accepted or activated, so it is removed in the same save as the review.
                // The user rows were locked above, before their status was read.
                var rejectedCreatedUserIds = pendingRows
                    .Where(r => r.ReviewStatus == ImportRowReviewStatus.Rejected && r.CreatedUserId.HasValue)
                    .Select(r => r.CreatedUserId!.Value)
                    .ToList();
                removedAccountCount = await UnusedImportAccountCleanup.RemoveAsync(
                    _context, batch, rejectedCreatedUserIds, transactionToken);

                // Enrich before this save so the audit row commits with the review it describes,
                // instead of depending on the later, best-effort notification save.
                _auditScope.Enrich(batch.Id.ToString(), $"Review completed: {acceptedCount} accepted, {rejectedCount} rejected, {alreadyEnrolledCount} skipped (already enrolled); batch status: {batch.Status}{UnusedImportAccountCleanup.RemovedSuffix(removedAccountCount)}.");
                await _context.SaveChangesAsync(transactionToken);
            }, cancellationToken);
        }
        catch (DbUpdateConcurrencyException exception)
        {
            throw new ConflictException("The batch or class was modified by another request. Refresh and try again.", exception, "IMPORT_CHANGED");
        }

        // Dispatch outbox email jobs
        if (outboxJobs.Count > 0)
        {
            _outboxProcessor.Trigger();
        }

        // Q4: Enqueue summary notification to HopeSchoolRepresentative submitter
        var targetClassName = targetClass != null ? targetClass.Name : "lớp học";
        // Enrollment, not System: it reports students placed into a class (the "classes" filter).
        _publisher.Enqueue(
            batch.SubmittedById,
            NotificationType.Enrollment,
            "Kết quả duyệt danh sách học viên",
            $"Đợt tải lên #{batch.Id} ({targetClassName}) đã được duyệt: {acceptedCount} chấp thuận, {rejectedCount} từ chối.",
            $"/hope-school-rep/import/history/{batch.Id}");

        if (newlyEnrolledStudentIds.Count > 0 && targetClass != null)
        {
            _publisher.EnqueueMany(
                newlyEnrolledStudentIds,
                NotificationType.Enrollment,
                $"Đã xếp vào lớp {targetClass.Name}",
                $"Bạn đã được xếp vào lớp học {targetClass.Name} ({targetClass.Course.Name}).",
                "/student/courses");
        }

        // P2: Resilient notification persistence with retry restricted strictly to transient failures
        const int maxNotificationSaveAttempts = 3;
        var notificationPersisted = false;
        for (var attempt = 1; attempt <= maxNotificationSaveAttempts; attempt++)
        {
            try
            {
                await _context.SaveChangesAsync(cancellationToken);
                notificationPersisted = true;
                break;
            }
            catch (Exception ex) when (attempt < maxNotificationSaveAttempts && !cancellationToken.IsCancellationRequested && IsTransientException(ex))
            {
                _logger.LogWarning(ex, "Attempt {Attempt}/{MaxAttempts} encountered transient failure saving notifications for import batch review #{BatchId}. Retrying...",
                    attempt, maxNotificationSaveAttempts, batch.Id);
                await Task.Delay(TimeSpan.FromMilliseconds(attempt * 100), cancellationToken);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Failed to persist notifications for import batch review #{BatchId} on attempt {Attempt}/{MaxAttempts}. Aborting notification retries.",
                    batch.Id, attempt, maxNotificationSaveAttempts);
                break;
            }
        }

        if (notificationPersisted)
        {
            try
            {
                await _publisher.DispatchQueuedRealtimeAsync(cancellationToken);
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "Failed to dispatch realtime notifications for import batch review #{BatchId}.", batch.Id);
            }
        }

        // P2: Graceful fallback: if DB query fails after commit, build response from in-memory state
        try
        {
            return await _context.ImportBatches.AsNoTracking().Where(item => item.Id == batch.Id)
                .Select(ImportBatchProjection.Detail).SingleAsync(cancellationToken);
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Failed to reload import batch #{BatchId} detail from database after review commit. Constructing response from in-memory state.", batch.Id);
            return ImportBatchProjection.ToDetail(batch, actor.FullName, targetClass);
        }
    }

    private static bool IsTransientException(Exception exception)
    {
        if (exception is TimeoutException)
        {
            return true;
        }

        if (exception is System.Data.Common.DbException dbEx && dbEx.IsTransient)
        {
            return true;
        }

        if (exception is DbUpdateException dbUpdateEx)
        {
            if (dbUpdateEx.InnerException is System.Data.Common.DbException innerDbEx && innerDbEx.IsTransient)
            {
                return true;
            }

            if (dbUpdateEx.InnerException is TimeoutException)
            {
                return true;
            }
        }

        return false;
    }
}
