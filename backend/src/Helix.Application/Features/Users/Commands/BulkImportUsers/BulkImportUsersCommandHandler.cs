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
    /// <summary>
    /// BR-03: activation links last 72 hours.
    /// </summary>

    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;
    private readonly IOutboxEmailProcessor _outboxProcessor;
    private readonly IAuditScope _auditScope;
    private readonly IAppUrlService _appUrlService;
    private readonly IDateTimeService _clock;
    private readonly ILogger<BulkImportUsersCommandHandler> _logger;

    public BulkImportUsersCommandHandler(
        IApplicationDbContext context,
        ICurrentUserService currentUser,
        IOutboxEmailProcessor outboxProcessor,
        IAuditScope auditScope,
        IAppUrlService appUrlService,
        IDateTimeService clock,
        ILogger<BulkImportUsersCommandHandler> logger)
    {
        _context = context;
        _currentUser = currentUser;
        _outboxProcessor = outboxProcessor;
        _auditScope = auditScope;
        _appUrlService = appUrlService;
        _clock = clock;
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

        // ── Final duplicate guard (race-safe) ─────────────────────────
        var emails = normalizedRows.Select(r => r.Email).ToList();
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

        // ── Create user entities ──────────────────────────────────────
        var now = new DateTimeOffset(DateTime.SpecifyKind(_clock.UtcNow, DateTimeKind.Utc));
        // The raw token only goes into the emailed link; the user row stores its hash.
        var invites = normalizedRows.Select(row =>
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
        var users = invites.Select(invite => invite.User).ToList();

        var importRequest = new BulkImportRequest
        {
            SubmittedById = actor.Id,
            ClientRequestId = request.ClientRequestId,
            PayloadHash = payloadHash,
            FileName = fileName,
            CreatedCount = users.Count,
            CreatedUsersJson = "[]",
            CreatedAt = now,
            UpdatedAt = now
        };

        BulkImportResultDto? result = null;
        var outboxJobs = new List<OutboxEmailJob>();
        try
        {
            if (request.ClassId is not long classId)
            {
                outboxJobs = CreateOutboxJobs(invites, now, className: null);
                await _context.ExecuteInTransactionAsync(async transactionToken =>
                {
                    _context.Users.AddRange(users);
                    _context.OutboxEmailJobs.AddRange(outboxJobs);
                    _context.BulkImportRequests.Add(importRequest);

                    EnrichAudit(fileName, users.Count, targetClass: null);
                    await _context.SaveChangesAsync(transactionToken);
                    _auditScope.Enrich(importRequest.Id.ToString(System.Globalization.CultureInfo.InvariantCulture), details: null);

                    // Identity keys exist only after the insert: snapshot the result
                    // for idempotent replays within the same transaction.
                    result = BuildResult(users, targetClass: null);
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
                        var targetClass = await LoadClassForAdmissionAsync(classId, transactionToken);
                        if (targetClass is null)
                        {
                            throw new NotFoundException(nameof(Class), classId, "CLASS_NOT_FOUND");
                        }

                        ValidateAdmissionClass(targetClass, users.Count);

                        outboxJobs = CreateOutboxJobs(invites, now, className: targetClass.Name);

                        _context.Users.AddRange(users);
                        _context.OutboxEmailJobs.AddRange(outboxJobs);
                        _context.BulkImportRequests.Add(importRequest);

                        EnrichAudit(fileName, users.Count, targetClass);
                        await _context.SaveChangesAsync(transactionToken);
                        _auditScope.Enrich(importRequest.Id.ToString(System.Globalization.CultureInfo.InvariantCulture), details: null);

                        var enrolledAt = new DateTimeOffset(
                            DateTime.SpecifyKind(_clock.UtcNow, DateTimeKind.Utc));
                        var enrollments = users.Select(user => new Enrollment
                        {
                            StudentId = user.Id,
                            ClassId = targetClass.Id,
                            Status = EnrollmentStatus.Active,
                            EnrolledAt = enrolledAt
                        }).ToList();
                        _context.Enrollments.AddRange(enrollments);

                        result = BuildResult(users, targetClass);
                        importRequest.CreatedUsersJson = JsonSerializer.Serialize(result.CreatedUsers);
                        await _context.SaveChangesAsync(transactionToken);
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

        var createdUsers = JsonSerializer.Deserialize<List<BulkImportCreatedUserDto>>(existing.CreatedUsersJson)
            ?? new List<BulkImportCreatedUserDto>();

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
            0,
            createdUsers,
            classId,
            className,
            enrolledCount,
            classCapacity);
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
        ClassAdmissionSnapshot? targetClass)
    {
        return new BulkImportResultDto(
            users.Count,
            0,
            users.Select(u => new BulkImportCreatedUserDto(u.Id, u.FullName, u.Email)).ToList(),
            targetClass?.Id,
            targetClass?.Name,
            targetClass is null ? null : targetClass.ActiveEnrollmentsCount + users.Count,
            targetClass?.Capacity);
    }

    /// <summary>
    /// Audit details for a bulk import: counts, file and class only. The students' emails are not
    /// written to the trail (it can be read and exported from the Admin area); the created accounts
    /// are recorded in the BulkImportRequest the audit row points to (EntityId, set after insert).
    /// </summary>
    private void EnrichAudit(
        string? fileName,
        int createdCount,
        ClassAdmissionSnapshot? targetClass)
    {
        var fileLine = !string.IsNullOrWhiteSpace(fileName)
            ? $"File: {fileName}\n"
            : "";

        var classLine = targetClass is not null
            ? $"Class: {targetClass.Name} (ID: {targetClass.Id})\n" +
              $"Enrollments: {createdCount} students added; class now has " +
              $"{targetClass.ActiveEnrollmentsCount + createdCount} active enrollments\n"
            : "";

        var details =
            $"Accounts: {createdCount} student accounts added\n" +
            fileLine +
            classLine +
            "Status: Active (Activation emails queued)";

        // The id of the BulkImportRequest is assigned by the first save; the caller sets it then.
        _auditScope.Enrich(entityId: null, details);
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
