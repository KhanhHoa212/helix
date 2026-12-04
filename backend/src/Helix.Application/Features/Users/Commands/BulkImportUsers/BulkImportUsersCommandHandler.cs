using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Classes.Common;
using Helix.Application.Features.Notifications;
using Helix.Application.Features.Users.DTOs;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace Helix.Application.Features.Users.Commands.BulkImportUsers;

public class BulkImportUsersCommandHandler
    : IRequestHandler<BulkImportUsersCommand, BulkImportResultDto>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;
    private readonly IOutboxEmailProcessor _outboxProcessor;
    private readonly IAuditScope _auditScope;
    private readonly IAppUrlService _appUrlService;
    private readonly IDateTimeService _clock;
    private readonly IAppNotificationPublisher _publisher;
    private readonly ILogger<BulkImportUsersCommandHandler> _logger;

    public BulkImportUsersCommandHandler(
        IApplicationDbContext context,
        ICurrentUserService currentUser,
        IOutboxEmailProcessor outboxProcessor,
        IAuditScope auditScope,
        IAppUrlService appUrlService,
        IDateTimeService clock,
        IAppNotificationPublisher publisher,
        ILogger<BulkImportUsersCommandHandler> logger)
    {
        _context = context;
        _currentUser = currentUser;
        _outboxProcessor = outboxProcessor;
        _auditScope = auditScope;
        _appUrlService = appUrlService;
        _clock = clock;
        _publisher = publisher;
        _logger = logger;
    }

    public async Task<BulkImportResultDto> Handle(
        BulkImportUsersCommand request,
        CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(_context, _currentUser, cancellationToken);

        var fileName = request.FileName?.Trim();
        var normalizedRows = request.Rows.Select(row => new
        {
            FullName = row.FullName.Trim(),
            Email = row.Email.Trim().ToLowerInvariant(),
            Phone = string.IsNullOrWhiteSpace(row.Phone) ? null : row.Phone.Trim()
        }).ToList();
        var payloadHash = ComputePayloadHash(fileName, request.ClassId, normalizedRows);

        // Idempotency fast path: a retried confirm with the same key + payload
        // returns the stored result instead of creating duplicate accounts.
        var replay = await FindReplayAsync(
            actor.Id, request.ClientRequestId, payloadHash, request.ClassId, cancellationToken);
        if (replay is not null)
        {
            _outboxProcessor.Trigger();
            return replay;
        }

        var now = new DateTimeOffset(DateTime.SpecifyKind(_clock.UtcNow, DateTimeKind.Utc));
        var emails = normalizedRows.Select(r => r.Email).ToList();

        var importRequest = new BulkImportRequest
        {
            SubmittedById = actor.Id,
            ClientRequestId = request.ClientRequestId,
            PayloadHash = payloadHash,
            FileName = fileName,
            CreatedCount = 0,
            CreatedUsersJson = "[]",
            CreatedAt = now,
            UpdatedAt = now
        };

        BulkImportResultDto? result = null;
        var outboxJobs = new List<OutboxEmailJob>();
        var newlyEnrolledExistingIds = new List<long>();
        ClassAdmissionSnapshot? enrolledClass = null;
        try
        {
            if (request.ClassId is not long classId)
            {
                // ── Final duplicate guard (race-safe) ─────────────────
                // Without a class there is nothing to do for an existing account.
                var existingEmails = await _context.Users
                    .AsNoTracking()
                    .Where(u => emails.Contains(u.Email.ToLower()))
                    .Select(u => u.Email.ToLower())
                    .ToListAsync(cancellationToken);

                if (existingEmails.Count > 0)
                {
                    var duplicates = string.Join(", ", existingEmails.Take(5));
                    throw new ConflictException(
                        $"The following email(s) are already registered: {duplicates}. Please remove them and try again.");
                }

                var invites = CreateInvites(normalizedRows.Select(r => (r.FullName, r.Email, r.Phone)), now);
                var users = invites.Select(invite => invite.User).ToList();
                importRequest.CreatedCount = users.Count;
                outboxJobs = CreateOutboxJobs(invites, now, className: null);
                await _context.ExecuteInTransactionAsync(async transactionToken =>
                {
                    _context.Users.AddRange(users);
                    _context.OutboxEmailJobs.AddRange(outboxJobs);
                    _context.BulkImportRequests.Add(importRequest);

                    EnrichAudit(fileName, users.Count, 0, 0, targetClass: null);
                    await _context.SaveChangesAsync(transactionToken);
                    _auditScope.Enrich(importRequest.Id.ToString(System.Globalization.CultureInfo.InvariantCulture), details: null);

                    // Identity keys exist only after the insert: snapshot the result
                    // for idempotent replays within the same transaction.
                    result = BuildResult(users, 0, 0, targetClass: null);
                    importRequest.CreatedUsersJson = JsonSerializer.Serialize(result.CreatedUsers);
                    await _context.SaveChangesAsync(transactionToken);
                }, cancellationToken);
            }
            else
            {
                await _context.ExecuteClassEnrollmentAsync(
                    actor.Id,
                    classId,
                    classId,
                    async transactionToken =>
                    {
                        // The lambda owns everything it builds so a re-run starts clean.
                        outboxJobs = new List<OutboxEmailJob>();
                        newlyEnrolledExistingIds = new List<long>();

                        var targetClass = await LoadClassForAdmissionAsync(classId, transactionToken);
                        if (targetClass is null)
                        {
                            throw new NotFoundException(nameof(Class), classId, "CLASS_NOT_FOUND");
                        }

                        // Re-classify on the server inside the enrollment lock; the client preview is not trusted.
                        // Existing users are locked in ascending id order, like the Hope School review.
                        var existingIds = await _context.Users
                            .AsNoTracking()
                            .Where(u => emails.Contains(u.Email.ToLower()))
                            .Select(u => u.Id)
                            .ToListAsync(transactionToken);
                        var existingUsers = new List<User>();
                        if (existingIds.Count > 0)
                        {
                            var sortedIds = existingIds.Distinct().OrderBy(id => id).ToArray();
                            await _context.LockUsersAsync(sortedIds, transactionToken);
                            existingUsers = await _context.Users
                                .Where(u => sortedIds.Contains(u.Id))
                                .ToListAsync(transactionToken);
                        }

                        var existingByEmail = existingUsers
                            .GroupBy(u => u.Email.ToLowerInvariant())
                            .ToDictionary(g => g.Key, g => g.First(), StringComparer.OrdinalIgnoreCase);

                        var activeInClass = existingUsers.Count > 0
                            ? (await _context.Enrollments.AsNoTracking()
                                .Where(e => e.ClassId == classId && e.Status == EnrollmentStatus.Active)
                                .Select(e => e.StudentId)
                                .ToListAsync(transactionToken)).ToHashSet()
                            : new HashSet<long>();

                        var pendingNewEmails = await FindPendingNewEmailsAsync(emails, existingByEmail.Keys, transactionToken);

                        var newRows = new List<(string FullName, string Email, string? Phone)>();
                        var existingToEnroll = new List<(User User, string FullName)>();
                        var skipped = 0;
                        foreach (var row in normalizedRows)
                        {
                            existingByEmail.TryGetValue(row.Email, out var existingUser);
                            var status = ImportAccountClassifier.Classify(existingUser, activeInClass);
                            switch (status)
                            {
                                case ImportAccountClassifier.NotStudent:
                                    throw new ConflictException(
                                        $"The email {row.Email} belongs to a non-student account and cannot be imported.",
                                        "IMPORT_EMAIL_NOT_STUDENT");
                                case ImportAccountStatus.New:
                                    if (pendingNewEmails.Contains(row.Email))
                                    {
                                        throw new ConflictException(
                                            $"The email {row.Email} is already included in a pending import.",
                                            "IMPORT_EMAIL_PENDING");
                                    }
                                    newRows.Add((row.FullName, row.Email, row.Phone));
                                    break;
                                case ImportAccountStatus.Existing:
                                    existingToEnroll.Add((existingUser!, row.FullName));
                                    break;
                                default:
                                    // AlreadyInClass or Inactive: nothing to do, no seat, no email.
                                    skipped++;
                                    break;
                            }
                        }

                        // Only rows that really get a new enrollment take a seat.
                        ValidateAdmissionClass(targetClass, newRows.Count + existingToEnroll.Count);

                        var invites = CreateInvites(newRows, now);
                        var users = invites.Select(invite => invite.User).ToList();
                        importRequest.CreatedCount = users.Count;
                        outboxJobs = CreateOutboxJobs(invites, now, className: targetClass.Name);
                        _context.Users.AddRange(users);

                        foreach (var (existingUser, importedName) in existingToEnroll)
                        {
                            outboxJobs.Add(PrepareExistingStudent(existingUser, importedName, targetClass, now));
                            newlyEnrolledExistingIds.Add(existingUser.Id);
                        }

                        _context.OutboxEmailJobs.AddRange(outboxJobs);
                        _context.BulkImportRequests.Add(importRequest);

                        EnrichAudit(fileName, users.Count, existingToEnroll.Count, skipped, targetClass);
                        await _context.SaveChangesAsync(transactionToken);
                        _auditScope.Enrich(importRequest.Id.ToString(System.Globalization.CultureInfo.InvariantCulture), details: null);

                        var enrolledAt = new DateTimeOffset(
                            DateTime.SpecifyKind(_clock.UtcNow, DateTimeKind.Utc));
                        var enrollments = users.Select(user => user.Id)
                            .Concat(existingToEnroll.Select(item => item.User.Id))
                            .Select(studentId => new Enrollment
                            {
                                StudentId = studentId,
                                ClassId = targetClass.Id,
                                Status = EnrollmentStatus.Active,
                                EnrolledAt = enrolledAt
                            }).ToList();
                        _context.Enrollments.AddRange(enrollments);

                        result = BuildResult(users, existingToEnroll.Count, skipped, targetClass);
                        importRequest.CreatedUsersJson = JsonSerializer.Serialize(new StoredResult(
                            result.CreatedUsers, existingToEnroll.Count, skipped));
                        await _context.SaveChangesAsync(transactionToken);
                        enrolledClass = targetClass;
                    },
                    cancellationToken);
            }
        }
        catch (StudentImportConflictException)
        {
            // A simultaneous retry won the same request key: the failed transaction
            // is rolled back before this read of the winning request.
            replay = await FindReplayAsync(
                actor.Id, request.ClientRequestId, payloadHash, request.ClassId, cancellationToken);
            if (replay is not null)
            {
                _outboxProcessor.Trigger();
                return replay;
            }
            throw;
        }

        // ── Trigger durable outbox email processor ─────────────────────
        if (outboxJobs.Count > 0)
        {
            _outboxProcessor.Trigger();
        }

        await NotifyEnrolledExistingStudentsAsync(newlyEnrolledExistingIds, enrolledClass, cancellationToken);

        // The transaction above always produces a result or throws.
        return result ?? throw new InvalidOperationException("Bulk import completed without a result.");
    }

    private static string ComputePayloadHash(
        string? fileName,
        long? classId,
        IEnumerable<object> normalizedRows)
    {
        // Preserve the original hash shape when ClassId is omitted so requests
        // created before class admission was introduced still replay correctly.
        var payload = classId is null
            ? JsonSerializer.Serialize(new { FileName = fileName, Rows = normalizedRows })
            : JsonSerializer.Serialize(new { FileName = fileName, ClassId = classId, Rows = normalizedRows });
        return Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(payload)));
    }

    private async Task<BulkImportResultDto?> FindReplayAsync(
        long submitterId,
        Guid requestId,
        string payloadHash,
        long? classId,
        CancellationToken cancellationToken)
    {
        var existing = await _context.BulkImportRequests.AsNoTracking()
            .Where(request => request.SubmittedById == submitterId && request.ClientRequestId == requestId)
            .Select(request => new { request.PayloadHash, request.CreatedCount, request.CreatedUsersJson })
            .SingleOrDefaultAsync(cancellationToken);
        if (existing is null)
            return null;
        if (!string.Equals(existing.PayloadHash, payloadHash, StringComparison.Ordinal))
            throw new ConflictException("This request ID was already used for different data. Start a new import.");

        var (createdUsers, enrolledExistingCount, skippedCount) = ReadStoredResult(existing.CreatedUsersJson);

        string? className = null;
        short? classCapacity = null;
        int? enrolledCount = null;
        if (classId.HasValue)
        {
            var classInfo = await _context.Classes.AsNoTracking()
                .Where(item => item.Id == classId.Value)
                .Select(item => new
                {
                    item.Name,
                    item.Capacity,
                    EnrolledCount = item.Enrollments.Count(enrollment =>
                        enrollment.Status == EnrollmentStatus.Active)
                })
                .SingleOrDefaultAsync(cancellationToken);
            className = classInfo?.Name;
            classCapacity = classInfo?.Capacity;
            enrolledCount = classInfo?.EnrolledCount;
        }

        return new BulkImportResultDto(
            existing.CreatedCount,
            skippedCount,
            createdUsers,
            classId,
            className,
            enrolledCount,
            classCapacity,
            enrolledExistingCount);
    }

    /// <summary>
    /// Older requests stored a bare array of created users; class imports that also touch existing accounts
    /// store an object with the extra counts so a replay returns the same numbers.
    /// </summary>
    private static (List<BulkImportCreatedUserDto> CreatedUsers, int EnrolledExistingCount, int SkippedCount) ReadStoredResult(string json)
    {
        using var document = JsonDocument.Parse(json);
        if (document.RootElement.ValueKind == JsonValueKind.Array)
        {
            return (JsonSerializer.Deserialize<List<BulkImportCreatedUserDto>>(json) ?? [], 0, 0);
        }

        var stored = JsonSerializer.Deserialize<StoredResult>(json);
        return (stored?.CreatedUsers ?? [], stored?.EnrolledExistingCount ?? 0, stored?.SkippedCount ?? 0);
    }

    private async Task<HashSet<string>> FindPendingNewEmailsAsync(
        List<string> emails,
        IEnumerable<string> existingEmails,
        CancellationToken cancellationToken)
    {
        // A NEW email reserved by a pending Hope School import must not be created here.
        var pending = await _context.ImportBatchRows
            .AsNoTracking()
            .Where(r => r.PendingEmail != null && emails.Contains(r.PendingEmail))
            .Select(r => r.PendingEmail!)
            .ToListAsync(cancellationToken);
        var existing = new HashSet<string>(existingEmails, StringComparer.OrdinalIgnoreCase);
        return pending.Where(e => !existing.Contains(e)).ToHashSet(StringComparer.OrdinalIgnoreCase);
    }

    private async Task<ClassAdmissionSnapshot?> LoadClassForAdmissionAsync(
        long classId,
        CancellationToken cancellationToken)
    {
        return await _context.Classes
            .AsNoTracking()
            .Where(classEntity => classEntity.Id == classId)
            .Select(classEntity => new ClassAdmissionSnapshot(
                classEntity.Id,
                classEntity.Name,
                classEntity.Capacity,
                classEntity.Status,
                classEntity.EndDate,
                classEntity.Enrollments.Count(enrollment =>
                    enrollment.Status == EnrollmentStatus.Active),
                classEntity.Course.Name,
                classEntity.Course.Status,
                classEntity.Course.Program.Name,
                classEntity.Course.Program.Status))
            .SingleOrDefaultAsync(cancellationToken);
    }

    private void ValidateAdmissionClass(ClassAdmissionSnapshot targetClass, int incomingCount)
    {
        if (targetClass.Status is ClassStatus.Completed or ClassStatus.Archived)
        {
            throw new ConflictException(
                $"Class '{targetClass.Name}' is not open for admission.",
                "CLASS_NOT_OPEN");
        }

        if (targetClass.ProgramStatus != ProgramStatus.Active)
        {
            throw new ConflictException(
                $"Program '{targetClass.ProgramName}' is {targetClass.ProgramStatus}. " +
                $"Activate (publish) it before importing students into class '{targetClass.Name}'.",
                "IMPORT_PROGRAM_NOT_PUBLISHED");
        }

        if (targetClass.CourseStatus == CourseStatus.Archived)
        {
            throw new ConflictException(
                $"Course '{targetClass.CourseName}' is archived. " +
                $"Students cannot be imported into class '{targetClass.Name}'.",
                "IMPORT_COURSE_ARCHIVED");
        }

        var (today, _) = AcademicDeliveryPolicy.LocalTime(_clock.UtcNow);
        if (targetClass.EndDate.HasValue && targetClass.EndDate.Value < today)
        {
            throw new ValidationException(
                "classId",
                $"Class '{targetClass.Name}' has already ended and cannot receive new students.",
                "CLASS_ENDED");
        }

        if (targetClass.ActiveEnrollmentsCount + incomingCount > targetClass.Capacity)
        {
            throw new ValidationException(
                "classId",
                $"Class '{targetClass.Name}' does not have enough seats. " +
                $"Capacity is {targetClass.Capacity}, currently enrolled {targetClass.ActiveEnrollmentsCount}, " +
                $"and this import adds {incomingCount} students.",
                "CLASS_CAPACITY_EXCEEDED");
        }
    }

    private BulkImportResultDto BuildResult(
        IReadOnlyCollection<User> users,
        int enrolledExistingCount,
        int skippedCount,
        ClassAdmissionSnapshot? targetClass)
    {
        return new BulkImportResultDto(
            users.Count,
            skippedCount,
            users.Select(u => new BulkImportCreatedUserDto(u.Id, u.FullName, u.Email)).ToList(),
            targetClass?.Id,
            targetClass?.Name,
            targetClass is null ? null : targetClass.ActiveEnrollmentsCount + users.Count + enrolledExistingCount,
            targetClass?.Capacity,
            enrolledExistingCount);
    }

    /// <summary>
    /// Audit details for a bulk import: counts, file and class only. The students' emails are not
    /// written to the trail (it can be read and exported from the Admin area); the created accounts
    /// are recorded in the BulkImportRequest the audit row points to (EntityId, set after insert).
    /// </summary>
    private void EnrichAudit(
        string? fileName,
        int createdCount,
        int enrolledExistingCount,
        int skippedCount,
        ClassAdmissionSnapshot? targetClass)
    {
        var fileLine = !string.IsNullOrWhiteSpace(fileName)
            ? $"File: {fileName}\n"
            : "";

        var enrolledCount = createdCount + enrolledExistingCount;
        var classLine = targetClass is not null
            ? $"Class: {targetClass.Name} (ID: {targetClass.Id})\n" +
              $"Enrollments: {enrolledCount} students added; class now has " +
              $"{targetClass.ActiveEnrollmentsCount + enrolledCount} active enrollments\n"
            : "";

        var existingLine = targetClass is not null && (enrolledExistingCount > 0 || skippedCount > 0)
            ? $"Existing accounts: {enrolledExistingCount} enrolled, {skippedCount} skipped\n"
            : "";

        var details =
            $"Accounts: {createdCount} student accounts added\n" +
            fileLine +
            classLine +
            existingLine +
            "Status: Active (Activation emails queued)";

        // The id of the BulkImportRequest is assigned by the first save; the caller sets it then.
        _auditScope.Enrich(entityId: null, details);
    }

    private static List<(User User, string RawToken)> CreateInvites(
        IEnumerable<(string FullName, string Email, string? Phone)> rows,
        DateTimeOffset now)
    {
        // The raw token only goes into the emailed link; the user row stores its hash.
        return rows.Select(row =>
        {
            var (rawToken, tokenHash) = OneTimeToken.Create();
            var user = new User
            {
                FullName = row.FullName,
                Email = row.Email,
                Phone = row.Phone,
                PasswordHash = null, // set by student via activation link if desired
                Role = UserRole.Student,
                Status = UserStatus.Active,
                ActivationToken = tokenHash,
                ActivationTokenExpiresAt = now.Add(OneTimeToken.ActivationLifetime)
            };
            return (User: user, RawToken: rawToken);
        }).ToList();
    }

    /// <summary>
    /// Reuses an existing Student account for the class: the name follows the import (same rule as the
    /// Hope School review), the phone is left alone, and the student is told by email. A Pending account
    /// becomes Active with a new activation link; an Active one only gets the class placement email.
    /// </summary>
    private OutboxEmailJob PrepareExistingStudent(
        User user,
        string importedName,
        ClassAdmissionSnapshot targetClass,
        DateTimeOffset now)
    {
        if (!string.IsNullOrWhiteSpace(importedName) && importedName.Trim() != user.FullName)
        {
            user.FullName = importedName.Trim();
            user.UpdatedAt = now;
        }

        if (user.Status == UserStatus.Pending)
        {
            user.Status = UserStatus.Active;
            var (activationToken, activationTokenHash) = OneTimeToken.Create();
            user.ActivationToken = activationTokenHash;
            user.ActivationTokenExpiresAt = now.Add(OneTimeToken.ActivationLifetime);
            user.UpdatedAt = now;

            var (subject, body) = EmailTemplates.ImportedStudentAccountReady(
                user.FullName,
                user.Email,
                _appUrlService.GetActivationUrl(activationToken),
                className: targetClass.Name);
            return new OutboxEmailJob
            {
                ToEmail = user.Email,
                Subject = subject,
                Body = body,
                ExpiresAt = user.ActivationTokenExpiresAt,
                Status = OutboxEmailStatus.Pending,
                CreatedAt = now,
                UpdatedAt = now
            };
        }

        var (placementSubject, placementBody) = EmailTemplates.StudentEnrolledInClass(
            user.FullName,
            targetClass.Name,
            targetClass.CourseName,
            _appUrlService.GetLoginUrl());
        return new OutboxEmailJob
        {
            ToEmail = user.Email,
            Subject = placementSubject,
            Body = placementBody,
            Status = OutboxEmailStatus.Pending,
            CreatedAt = now,
            UpdatedAt = now
        };
    }

    /// <summary>
    /// Same in-app notification the Hope School review sends. It is best effort after the commit: a failure
    /// to save or push it must not report the committed import as failed.
    /// </summary>
    private async Task NotifyEnrolledExistingStudentsAsync(
        IReadOnlyCollection<long> studentIds,
        ClassAdmissionSnapshot? targetClass,
        CancellationToken cancellationToken)
    {
        if (studentIds.Count == 0 || targetClass is null)
            return;

        try
        {
            _publisher.EnqueueMany(
                studentIds,
                NotificationType.Enrollment,
                $"Đã xếp vào lớp {targetClass.Name}",
                $"Bạn đã được xếp vào lớp học {targetClass.Name} ({targetClass.CourseName}).",
                "/student/courses");
            await _context.SaveChangesAsync(cancellationToken);
            await _publisher.DispatchQueuedRealtimeAsync(cancellationToken);
        }
        catch (Exception ex) when (!cancellationToken.IsCancellationRequested)
        {
            _logger.LogWarning(ex, "Failed to persist or dispatch enrollment notifications for a bulk student import.");
        }
    }

    private List<OutboxEmailJob> CreateOutboxJobs(
        IEnumerable<(User User, string RawToken)> invites,
        DateTimeOffset now,
        string? className = null)
    {
        return invites.Select(invite =>
        {
            var u = invite.User;
            // Admin imports are approved immediately: the account is Active (and enrolled when a
            // class was chosen), so the link only sets an optional password.
            var (subject, body) = EmailTemplates.ImportedStudentAccountReady(
                u.FullName,
                u.Email,
                _appUrlService.GetActivationUrl(invite.RawToken),
                className: className);

            return new OutboxEmailJob
            {
                ToEmail = u.Email,
                Subject = subject,
                Body = body,
                ExpiresAt = u.ActivationTokenExpiresAt,
                Status = OutboxEmailStatus.Pending,
                CreatedAt = now,
                UpdatedAt = now
            };
        }).ToList();
    }

    private sealed record StoredResult(
        List<BulkImportCreatedUserDto> CreatedUsers,
        int EnrolledExistingCount,
        int SkippedCount);

    private sealed record ClassAdmissionSnapshot(
        long Id,
        string Name,
        short Capacity,
        ClassStatus Status,
        DateOnly? EndDate,
        int ActiveEnrollmentsCount,
        string CourseName,
        CourseStatus CourseStatus,
        string ProgramName,
        ProgramStatus ProgramStatus);
}
