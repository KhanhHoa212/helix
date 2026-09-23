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
    private readonly IEmailService _emailService;
    private readonly IAuditScope _auditScope;
    private readonly ILogger<BulkImportUsersCommandHandler> _logger;
    private readonly IAppUrlService _appUrlService;

    public BulkImportUsersCommandHandler(
        IApplicationDbContext context,
        IEmailService emailService,
        IAuditScope auditScope,
        IAppUrlService appUrlService,
        ILogger<BulkImportUsersCommandHandler> logger)
    {
        _context = context;
        _emailService = emailService;
        _auditScope = auditScope;
        _appUrlService = appUrlService;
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
        var now = DateTimeOffset.UtcNow;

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

        _context.Users.AddRange(users);
        await _context.SaveChangesAsync(cancellationToken);

        // ── Enrich audit log ──────────────────────────────────────────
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

        // ── Send activation emails (best-effort, non-blocking) ───────
        // Dispatched asynchronously so the HTTP response returns immediately (<100ms)
        // rather than blocking the admin for minutes over slow SMTP network roundtrips.
        var emailJobs = users.Select(u => (
            u.Id,
            u.FullName,
            u.Email,
            ActivationUrl: _appUrlService.GetActivationUrl(u.ActivationToken!)
        )).ToList();

        _ = Task.Run(() => SendActivationEmailsAsync(emailJobs));

        return new BulkImportResultDto(
            CreatedCount: users.Count,
            SkippedCount: 0,
            CreatedUsers: users.Select(u => new BulkImportCreatedUserDto(u.Id, u.FullName, u.Email)).ToList());
    }

    /// <summary>
    /// Sends activation emails in parallel batches (best-effort).
    /// Internal so unit tests can invoke and assert directly without timing dependencies.
    /// </summary>
    internal async Task SendActivationEmailsAsync(
        IReadOnlyList<(long Id, string FullName, string Email, string ActivationUrl)> emailJobs)
    {
        await Parallel.ForEachAsync(
            emailJobs,
            new ParallelOptions { MaxDegreeOfParallelism = 5 },
            async (job, _) =>
            {
                try
                {
                    var (subject, body) = EmailTemplates.AccountActivation(
                        job.FullName, job.Email, job.ActivationUrl);
                    await _emailService.SendEmailAsync(job.Email, subject, body, CancellationToken.None);
                }
                catch (Exception ex)
                {
                    _logger.LogWarning(ex,
                        "Activation email failed for bulk-imported user {UserId} ({Email}).",
                        job.Id, job.Email);
                }
            });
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
