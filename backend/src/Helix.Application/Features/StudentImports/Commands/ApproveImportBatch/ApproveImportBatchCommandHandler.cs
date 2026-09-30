using System.Security.Cryptography;
using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Notifications;
using Helix.Application.Features.StudentImports.DTOs;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Logging.Abstractions;

namespace Helix.Application.Features.StudentImports.Commands.ApproveImportBatch;

public class ApproveImportBatchCommandHandler : IRequestHandler<ApproveImportBatchCommand, ImportBatchDetailDto>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;
    private readonly IDateTimeService _clock;
    private readonly IAuditScope _auditScope;
    private readonly IStudentImportEmailDispatcher _emailDispatcher;
    private readonly IAppUrlService _urlService;
    private readonly IOutboxEmailProcessor _outboxProcessor;
    private readonly ILogger<ApproveImportBatchCommandHandler> _logger;

    public ApproveImportBatchCommandHandler(
        IApplicationDbContext context, ICurrentUserService currentUser, IDateTimeService clock,
        IAuditScope auditScope, IStudentImportEmailDispatcher emailDispatcher,
        IAppUrlService urlService, IOutboxEmailProcessor outboxProcessor,
        ILogger<ApproveImportBatchCommandHandler>? logger = null)
    {
        _context = context;
        _currentUser = currentUser;
        _clock = clock;
        _auditScope = auditScope;
        _emailDispatcher = emailDispatcher;
        _urlService = urlService;
        _outboxProcessor = outboxProcessor;
        _logger = logger ?? NullLogger<ApproveImportBatchCommandHandler>.Instance;
    }

    public async Task<ImportBatchDetailDto> Handle(ApproveImportBatchCommand request, CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(_context, _currentUser, cancellationToken);
        StudentImportAccess.RequireReviewer(actor);
        var batch = await _context.ImportBatches.Include(item => item.Rows)
            .SingleOrDefaultAsync(item => item.Id == request.BatchId, cancellationToken)
            ?? throw new NotFoundException(nameof(ImportBatch), request.BatchId);
        if (batch.Status != ImportBatchStatus.Pending || batch.UpdatedAt != request.ExpectedUpdatedAt)
            throw new ConflictException("The batch has already been reviewed or changed. Refresh and try again.");

        var emails = batch.Rows.Select(row => row.Email.ToLower()).ToList();
        var existingUsersQuery = _context.Users
            .Where(user => emails.Contains(user.Email.ToLower()));

        var existingUsers = request.UpdateExistingProfiles
            ? await existingUsersQuery.ToListAsync(cancellationToken)
            : await existingUsersQuery.AsNoTracking().ToListAsync(cancellationToken);

        var existingUserMap = existingUsers.ToDictionary(u => u.Email.ToLower(), StringComparer.OrdinalIgnoreCase);

        var now = new DateTimeOffset(_clock.UtcNow);
        var users = new List<User>(batch.Rows.Count);
        var updatedCount = 0;
        foreach (var row in batch.Rows)
        {
            row.PendingEmail = null;
            if (existingUserMap.TryGetValue(row.Email, out var existingUser))
            {
                row.CreatedUser = null;
                row.CreatedUserId = null;
                if (request.UpdateExistingProfiles)
                {
                    if (!string.IsNullOrWhiteSpace(row.FullName)) existingUser.FullName = row.FullName;
                    if (!string.IsNullOrWhiteSpace(row.Phone)) existingUser.Phone = row.Phone;
                    existingUser.UpdatedAt = now;
                    updatedCount++;
                }
                continue;
            }

            var user = new User
            {
                FullName = row.FullName, Email = row.Email, Phone = row.Phone,
                Role = UserRole.Student, Status = UserStatus.Pending, PasswordHash = null,
                ActivationToken = Convert.ToBase64String(RandomNumberGenerator.GetBytes(48))
                    .Replace('+', '-').Replace('/', '_').TrimEnd('='),
                ActivationTokenExpiresAt = now.AddHours(72)
            };
            users.Add(user);
            row.CreatedUser = user;
        }

        var outboxJobs = new List<OutboxEmailJob>(users.Count);
        foreach (var user in users)
        {
            var (subject, body) = EmailTemplates.AccountActivation(
                user.FullName, user.Email, _urlService.GetActivationUrl(user.ActivationToken!));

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

        batch.Status = ImportBatchStatus.Approved;
        batch.ReviewedById = actor.Id;
        batch.ReviewedAt = now;
        batch.RejectionReason = null;
        var skippedCount = batch.Rows.Count - users.Count;
        _auditScope.Enrich(batch.Id.ToString(), $"Student accounts created: {users.Count}, skipped existing: {skippedCount} (profiles updated: {updatedCount}); status: Approved.");
        try
        {
            await _context.ExecuteInTransactionAsync(async transactionToken =>
            {
                if (users.Count > 0)
                {
                    _context.Users.AddRange(users);
                    _context.OutboxEmailJobs.AddRange(outboxJobs);
                }
                await _context.SaveChangesAsync(transactionToken);
            }, cancellationToken);
        }
        catch (DbUpdateConcurrencyException exception)
        {
            throw new ConflictException("The batch was reviewed by another request. Refresh and try again.", exception);
        }

        if (outboxJobs.Count > 0)
        {
            _outboxProcessor.Trigger();
            try
            {
                _emailDispatcher.Queue(users.Select(user => new StudentImportActivationEmail(
                    user.Id, user.FullName, user.Email, user.ActivationToken!)).ToList());
            }
            catch (Exception exception)
            {
                _logger.LogWarning(exception, "Activation delivery could not be queued for import batch {BatchId}. Admin resend is available.", batch.Id);
            }
        }

        return await _context.ImportBatches.AsNoTracking().Where(item => item.Id == batch.Id)
            .Select(ImportBatchProjection.Detail).SingleAsync(cancellationToken);
    }
}
