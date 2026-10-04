using System.Security.Cryptography;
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
    private readonly IOutboxEmailProcessor _outboxProcessor;
    private readonly IAuditScope _auditScope;
    private readonly IAppUrlService _appUrlService;
    private readonly IDateTimeService _clock;
    private readonly ILogger<BulkImportUsersCommandHandler> _logger;

    public BulkImportUsersCommandHandler(
        IApplicationDbContext context,
        IOutboxEmailProcessor outboxProcessor,
        IAuditScope auditScope,
        IAppUrlService appUrlService,
        IDateTimeService clock,
        ILogger<BulkImportUsersCommandHandler> logger)
    {
        _context = context;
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
        // ── Final duplicate guard (race-safe) ─────────────────────────
        var emails = request.Rows.Select(r => r.Email.Trim().ToLowerInvariant()).ToList();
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
        var users = new List<User>(request.Rows.Count);
        var now = new DateTimeOffset(DateTime.SpecifyKind(_clock.UtcNow, DateTimeKind.Utc));

        foreach (var row in request.Rows)
        {
            var token = GenerateActivationToken();

            var user = new User
            {
                FullName = row.FullName.Trim(),
                Email = row.Email.Trim().ToLowerInvariant(),
                Phone = string.IsNullOrWhiteSpace(row.Phone) ? null : row.Phone.Trim(),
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

        _context.Users.AddRange(users);
        _context.OutboxEmailJobs.AddRange(outboxJobs);

        // ── Enrich audit log BEFORE SaveChanges ─────────────────────────
        // AuditBehavior creates the audit row pre-handler; enrichment must happen
        // before the single atomic SaveChanges so details are persisted.
        var auditEntityId = !string.IsNullOrWhiteSpace(request.FileName)
            ? request.FileName.Trim()
            : (users.Count > 0 ? $"Batch ({users.Count} students)" : "Import");
        if (auditEntityId.Length > 50)
        {
            auditEntityId = auditEntityId[..47] + "...";
        }

        var fileLine = !string.IsNullOrWhiteSpace(request.FileName)
            ? $"File: {request.FileName.Trim()}\n"
            : "";

        var details =
            $"Accounts: {users.Count} student accounts added\n" +
            fileLine +
            "Status: Pending (Activation links sent)\n" +
            $"Emails: {string.Join(", ", users.Select(u => u.Email))}";
        if (details.Length > 1000)
        {
            details = details[..997] + "...";
        }

        _auditScope.Enrich(auditEntityId, details);

        await _context.SaveChangesAsync(cancellationToken);

        // ── Trigger durable outbox email processor ─────────────────────
        if (outboxJobs.Count > 0)
        {
            _outboxProcessor.Trigger();
        }

        return new BulkImportResultDto(
            CreatedCount: users.Count,
            SkippedCount: 0,
            CreatedUsers: users.Select(u => new BulkImportCreatedUserDto(u.Id, u.FullName, u.Email)).ToList());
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
