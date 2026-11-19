using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Classes.Common;
using Helix.Application.Features.StudentImports.DTOs;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.StudentImports.Commands.SubmitImportBatch;

public class SubmitImportBatchCommandHandler : IRequestHandler<SubmitImportBatchCommand, ImportBatchSummaryDto>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;
    private readonly IDateTimeService _clock;
    private readonly IAuditScope _auditScope;
    private readonly IAppNotificationPublisher _publisher;

    public SubmitImportBatchCommandHandler(
        IApplicationDbContext context,
        ICurrentUserService currentUser,
        IDateTimeService clock,
        IAuditScope auditScope,
        IAppNotificationPublisher publisher)
    {
        _context = context;
        _currentUser = currentUser;
        _clock = clock;
        _auditScope = auditScope;
        _publisher = publisher;
    }

    public SubmitImportBatchCommandHandler(
        IApplicationDbContext context,
        ICurrentUserService currentUser,
        IAuditScope auditScope,
        IAppNotificationPublisher publisher)
        : this(context, currentUser, new SystemDateTimeService(), auditScope, publisher)
    {
    }

    private class SystemDateTimeService : IDateTimeService
    {
        public DateTime UtcNow => DateTime.UtcNow;
    }

    public async Task<ImportBatchSummaryDto> Handle(SubmitImportBatchCommand request, CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(_context, _currentUser, cancellationToken);
        StudentImportAccess.RequireRepresentative(actor);

        if (request.ClassId <= 0)
        {
            throw new ConflictException("A target class must be selected for student import.", "IMPORT_CLASS_REQUIRED");
        }

        var targetClass = await _context.Classes.AsNoTracking()
            .Include(c => c.Course).ThenInclude(c => c.Program)
            .Include(c => c.Enrollments)
            .FirstOrDefaultAsync(c => c.Id == request.ClassId, cancellationToken)
            ?? throw new NotFoundException(nameof(Class), request.ClassId, "IMPORT_CLASS_NOT_FOUND");

        if (targetClass.Status is ClassStatus.Completed or ClassStatus.Archived)
            throw new ConflictException("Cannot import students into an archived or completed class.", "IMPORT_CLASS_CLOSED");

        AcademicDeliveryPolicy.RequireOpenCourse(targetClass.Course.Status, targetClass.Course.Program.Status);
        StudentImportAccess.RequirePublishedProgram(targetClass.Course.Program.Status);

        var alreadyEnrolledUserIds = new HashSet<long>();
        foreach (var enrollment in targetClass.Enrollments.Where(e => e.Status == EnrollmentStatus.Active))
        {
            alreadyEnrolledUserIds.Add(enrollment.StudentId);
        }

        var fileName = string.IsNullOrWhiteSpace(request.FileName) ? null : request.FileName.Trim();
        var rows = request.Rows.OrderBy(row => row.SourceRowNumber).Select(row => row with
        {
            FullName = row.FullName.Trim(),
            Email = row.Email.Trim().ToLowerInvariant(),
            Phone = string.IsNullOrWhiteSpace(row.Phone) ? null : row.Phone.Trim()
        }).ToList();

        var payloadHash = Convert.ToHexString(SHA256.HashData(
            Encoding.UTF8.GetBytes(JsonSerializer.Serialize(new { ClassId = request.ClassId, FileName = fileName, Rows = rows }))));

        var replay = await FindReplayAsync(actor.Id, request.ClientRequestId, payloadHash, cancellationToken);
        if (replay is not null)
            return replay;

        var emails = rows.Select(row => row.Email).Distinct().ToList();

        var existingUsers = await _context.Users
            .Where(user => emails.Contains(user.Email.ToLower()))
            .ToListAsync(cancellationToken);
        var existingUserMap = existingUsers.ToDictionary(u => u.Email.ToLower(), StringComparer.OrdinalIgnoreCase);

        // Only reserve emails that do NOT yet exist in users table
        var newEmails = emails.Where(e => !existingUserMap.ContainsKey(e)).ToList();
        if (newEmails.Count > 0)
        {
            var pendingEmails = await _context.ImportBatchRows.AsNoTracking()
                .Where(row => row.PendingEmail != null && newEmails.Contains(row.PendingEmail))
                .Select(row => row.PendingEmail!)
                .ToListAsync(cancellationToken);

            if (pendingEmails.Count > 0)
            {
                throw new ConflictException("A student email is already being created in another pending import. Refresh and try again.", "IMPORT_EMAIL_PENDING");
            }
        }

        var now = new DateTimeOffset(_clock.UtcNow);
        var usersToCreate = new List<User>();
        var batchRows = new List<ImportBatchRow>(rows.Count);

        foreach (var row in rows)
        {
            if (!existingUserMap.TryGetValue(row.Email, out var existingUser))
            {
                // New student account in Pending status without password or activation token (generated upon acceptance - Q2)
                var newUser = new User
                {
                    FullName = row.FullName,
                    Email = row.Email,
                    Phone = row.Phone,
                    Role = UserRole.Student,
                    Status = UserStatus.Pending,
                    PasswordHash = null,
                    ActivationToken = null,
                    ActivationTokenExpiresAt = null,
                    CreatedAt = now,
                    UpdatedAt = now
                };

                usersToCreate.Add(newUser);

                batchRows.Add(new ImportBatchRow
                {
                    SourceRowNumber = row.SourceRowNumber,
                    FullName = row.FullName,
                    Email = row.Email,
                    Phone = row.Phone,
                    PendingEmail = row.Email,
                    CreatedUser = newUser,
                    ReviewStatus = ImportRowReviewStatus.Pending,
                    CreatedAt = now,
                    UpdatedAt = now
                });
            }
            else
            {
                // Reuse existing account (BR-05 / BR-08)
                if (existingUser.Role != UserRole.Student)
                {
                    // Never enroll a staff or representative account as a student.
                    throw new ValidationException(nameof(request.Rows), $"Row {row.SourceRowNumber}: this email belongs to a non-student account and cannot be imported.", "IMPORT_EMAIL_NOT_STUDENT");
                }

                if (existingUser.Status == UserStatus.Inactive)
                {
                    // Inactive accounts cannot be reactivated by Coordinator (Admin only)
                    batchRows.Add(new ImportBatchRow
                    {
                        SourceRowNumber = row.SourceRowNumber,
                        FullName = row.FullName,
                        Email = row.Email,
                        Phone = row.Phone,
                        PendingEmail = null,
                        MatchedUserId = existingUser.Id,
                        ReviewStatus = ImportRowReviewStatus.Skipped,
                        RejectionReason = "Tài khoản đang ở trạng thái Vô hiệu hóa (Inactive). Cần Quản trị viên kích hoạt lại.",
                        CreatedAt = now,
                        UpdatedAt = now
                    });
                }
                else if (alreadyEnrolledUserIds.Contains(existingUser.Id))
                {
                    // Already enrolled in the target class
                    batchRows.Add(new ImportBatchRow
                    {
                        SourceRowNumber = row.SourceRowNumber,
                        FullName = row.FullName,
                        Email = row.Email,
                        Phone = row.Phone,
                        PendingEmail = null,
                        MatchedUserId = existingUser.Id,
                        ReviewStatus = ImportRowReviewStatus.Skipped,
                        RejectionReason = "Học viên đã tham gia lớp học này.",
                        CreatedAt = now,
                        UpdatedAt = now
                    });
                }
                else
                {
                    // Existing Active or Pending account
                    batchRows.Add(new ImportBatchRow
                    {
                        SourceRowNumber = row.SourceRowNumber,
                        FullName = row.FullName,
                        Email = row.Email,
                        Phone = row.Phone,
                        PendingEmail = null,
                        MatchedUserId = existingUser.Id,
                        ReviewStatus = ImportRowReviewStatus.Pending,
                        CreatedAt = now,
                        UpdatedAt = now
                    });
                }
            }
        }

        if (usersToCreate.Count > 0)
        {
            _context.Users.AddRange(usersToCreate);
        }

        var batch = new ImportBatch
        {
            SubmittedById = actor.Id,
            ClassId = request.ClassId,
            FileName = fileName,
            Status = ImportBatchStatus.Pending,
            TotalRecords = batchRows.Count,
            ClientRequestId = request.ClientRequestId,
            PayloadHash = payloadHash,
            CreatedAt = now,
            UpdatedAt = now,
            Rows = batchRows
        };

        _context.ImportBatches.Add(batch);

        // Tell the Coordinators a list is waiting for review. Saved with the batch, so neither exists
        // without the other; a replayed request returned above and never notifies twice. The batch id
        // is not known before the save, so the message names the sender, size and class instead.
        var coordinatorIds = await _context.Users.AsNoTracking()
            .Where(user => user.Role == UserRole.Coordinator && user.Status == UserStatus.Active)
            .Select(user => user.Id)
            .ToListAsync(cancellationToken);
        var senderName = string.IsNullOrWhiteSpace(actor.FullName) ? "Đại diện Hope School" : actor.FullName.Trim();
        _publisher.EnqueueMany(
            coordinatorIds,
            NotificationType.Enrollment,
            "Danh sách học viên mới chờ duyệt",
            $"{senderName} đã gửi danh sách {batchRows.Count} học viên cho lớp {targetClass.Name}.",
            "/coordinator/import-reviews");

        // The audit row (added by AuditBehavior before this handler) is written by these saves, so it
        // must be enriched before them: enriching after the last save changes nothing in the database.
        // Counts only, never the students' names or emails (PII stays in the batch, not in the trail).
        var newAccountCount = usersToCreate.Count;
        _auditScope.Enrich(
            entityId: null,
            details: $"Rows: {batchRows.Count}; new accounts: {newAccountCount}; existing accounts: {batchRows.Count - newAccountCount}; " +
                     $"class #{request.ClassId}; status: Pending review.");

        // The batch id exists only after the insert. Both saves share one transaction, so the batch
        // and an audit row that names it commit together or not at all.
        await _context.ExecuteInTransactionAsync(async transactionToken =>
        {
            await _context.SaveChangesAsync(transactionToken);
            _auditScope.Enrich(batch.Id.ToString(System.Globalization.CultureInfo.InvariantCulture), details: null);
            await _context.SaveChangesAsync(transactionToken);
        }, cancellationToken);
        await _publisher.DispatchQueuedRealtimeAsync(cancellationToken);

        return await _context.ImportBatches.AsNoTracking().Where(item => item.Id == batch.Id)
            .Select(ImportBatchProjection.Summary).SingleAsync(cancellationToken);
    }

    private async Task<ImportBatchSummaryDto?> FindReplayAsync(
        long actorId, Guid clientRequestId, string payloadHash, CancellationToken cancellationToken)
    {
        var existing = await _context.ImportBatches.AsNoTracking()
            .Where(b => b.SubmittedById == actorId && b.ClientRequestId == clientRequestId)
            .Select(b => new { b.Id, b.PayloadHash })
            .FirstOrDefaultAsync(cancellationToken);

        if (existing is null)
            return null;

        if (!string.Equals(existing.PayloadHash, payloadHash, StringComparison.Ordinal))
        {
            throw new ConflictException(
                "A student import request with the same client request id already exists with different content.",
                "IMPORT_IDEMPOTENCY_CONFLICT");
        }

        return await _context.ImportBatches.AsNoTracking()
            .Where(b => b.Id == existing.Id)
            .Select(ImportBatchProjection.Summary)
            .SingleAsync(cancellationToken);
    }
}
