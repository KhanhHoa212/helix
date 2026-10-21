using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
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
    private const int ActivationTokenExpiryHours = 72;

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
        var payloadHash = Convert.ToHexString(SHA256.HashData(
            Encoding.UTF8.GetBytes(JsonSerializer.Serialize(new { FileName = fileName, Rows = normalizedRows }))));

        // Idempotency fast path: a retried confirm with the same key + payload
        // returns the stored result instead of creating duplicate accounts.
        var replay = await FindReplayAsync(actor.Id, request.ClientRequestId, payloadHash, cancellationToken);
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
        var users = new List<User>(normalizedRows.Count);
        var now = new DateTimeOffset(DateTime.SpecifyKind(_clock.UtcNow, DateTimeKind.Utc));

        foreach (var row in normalizedRows)
        {
            var token = GenerateActivationToken();

            var user = new User
            {
                FullName = row.FullName,
                Email = row.Email,
                Phone = row.Phone,
                PasswordHash = null, // set by student via activation link
                Role = UserRole.Student,
                Status = UserStatus.Pending,
                ActivationToken = token,
                ActivationTokenExpiresAt = now.AddHours(ActivationTokenExpiryHours)
            };

            users.Add(user);
        }

        var outboxJobs = users.Select(u =>
        {
            var (subject, body) = EmailTemplates.AccountActivation(
                u.FullName, u.Email, _appUrlService.GetActivationUrl(u.ActivationToken!));

            return new OutboxEmailJob
            {
                ToEmail = u.Email,
                Subject = subject,
                Body = body,
                Status = OutboxEmailStatus.Pending,
                CreatedAt = now,
                UpdatedAt = now
            };
        }).ToList();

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

        _context.Users.AddRange(users);
        _context.OutboxEmailJobs.AddRange(outboxJobs);
        _context.BulkImportRequests.Add(importRequest);

        // ── Enrich audit log BEFORE SaveChanges ─────────────────────────
        // AuditBehavior creates the audit row pre-handler; enrichment must happen
        // before the single atomic SaveChanges so details are persisted.
        var auditEntityId = !string.IsNullOrWhiteSpace(fileName)
            ? fileName
            : (users.Count > 0 ? $"Batch ({users.Count} students)" : "Import");
        if (auditEntityId.Length > 50)
        {
            auditEntityId = auditEntityId[..47] + "...";
        }

        var fileLine = !string.IsNullOrWhiteSpace(fileName)
            ? $"File: {fileName}\n"
            : "";

        var details =
            $"Accounts: {users.Count} student accounts added\n" +
            fileLine +
            "Status: Pending (Activation emails queued)\n" +
            $"Emails: {string.Join(", ", users.Select(u => u.Email))}";
        if (details.Length > 1000)
        {
            details = details[..997] + "...";
        }

        _auditScope.Enrich(auditEntityId, details);

        BulkImportResultDto? result = null;
        try
        {
            await _context.ExecuteInTransactionAsync(async transactionToken =>
            {
                await _context.SaveChangesAsync(transactionToken);
                // Identity keys exist only after the insert: snapshot the result
                // for idempotent replays within the same transaction.
                result = new BulkImportResultDto(
                    CreatedCount: users.Count,
                    SkippedCount: 0,
                    CreatedUsers: users.Select(u => new BulkImportCreatedUserDto(u.Id, u.FullName, u.Email)).ToList());
                importRequest.CreatedUsersJson = JsonSerializer.Serialize(result.CreatedUsers);
                await _context.SaveChangesAsync(transactionToken);
            }, cancellationToken);
        }
        catch (StudentImportConflictException)
        {
            // A simultaneous retry won the same request key: the failed transaction
            // is rolled back before this read of the winning request.
            replay = await FindReplayAsync(actor.Id, request.ClientRequestId, payloadHash, cancellationToken);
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

    private async Task<BulkImportResultDto?> FindReplayAsync(
        long submitterId, Guid requestId, string payloadHash, CancellationToken cancellationToken)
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
        return new BulkImportResultDto(existing.CreatedCount, 0, createdUsers);
    }

    /// <summary>
    /// URL-safe Base64 token, 48 random bytes → 64 characters.
    /// </summary>
    private static string GenerateActivationToken()
    {
        var bytes = RandomNumberGenerator.GetBytes(48);
        return Convert.ToBase64String(bytes)
            .Replace('+', '-')
            .Replace('/', '_')
            .TrimEnd('=');
    }
}
