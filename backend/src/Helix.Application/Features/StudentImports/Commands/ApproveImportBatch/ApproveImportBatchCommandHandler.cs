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

namespace Helix.Application.Features.StudentImports.Commands.ApproveImportBatch;

public class ApproveImportBatchCommandHandler : IRequestHandler<ApproveImportBatchCommand, ImportBatchDetailDto>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;
    private readonly IDateTimeService _clock;
    private readonly IAuditScope _auditScope;
    private readonly IAppUrlService _urlService;
    private readonly IOutboxEmailProcessor _outboxProcessor;
    private readonly ILogger<ApproveImportBatchCommandHandler> _logger;

    public ApproveImportBatchCommandHandler(
        IApplicationDbContext context, ICurrentUserService currentUser, IDateTimeService clock,
        IAuditScope auditScope, IAppUrlService urlService, IOutboxEmailProcessor outboxProcessor,
        ILogger<ApproveImportBatchCommandHandler> logger)
    {
        _context = context;
        _currentUser = currentUser;
        _clock = clock;
        _auditScope = auditScope;
        _urlService = urlService;
        _outboxProcessor = outboxProcessor;
        _logger = logger;
    }

    public async Task<ImportBatchDetailDto> Handle(ApproveImportBatchCommand request, CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(_context, _currentUser, cancellationToken);
        StudentImportAccess.RequireReviewer(actor);
        var batch = await _context.ImportBatches
            .Include(item => item.Rows)
            .Include(item => item.Class)
            .SingleOrDefaultAsync(item => item.Id == request.BatchId, cancellationToken)
            ?? throw new NotFoundException(nameof(ImportBatch), request.BatchId, "IMPORT_BATCH_NOT_FOUND");
        if (batch.Status != ImportBatchStatus.Pending || batch.UpdatedAt != request.ExpectedUpdatedAt)
            throw new ConflictException("The batch has already been reviewed or changed. Refresh and try again.", "IMPORT_CHANGED");

        var emails = batch.Rows.Select(row => row.Email.ToLower()).ToList();
        var existingUsersQuery = _context.Users
            .Where(user => emails.Contains(user.Email.ToLower()));

        var existingUsers = request.UpdateExistingProfiles
            ? await existingUsersQuery.ToListAsync(cancellationToken)
            : await existingUsersQuery.AsNoTracking().ToListAsync(cancellationToken);

        var existingUserMap = existingUsers.ToDictionary(u => u.Email.ToLower(), StringComparer.OrdinalIgnoreCase);

        var now = new DateTimeOffset(_clock.UtcNow);
        var users = new List<User>(batch.Rows.Count);
        var outboxJobs = new List<OutboxEmailJob>(batch.Rows.Count);
        var updatedCount = 0;

        foreach (var row in batch.Rows)
        {
            row.PendingEmail = null;
            if (row.ReviewStatus == ImportRowReviewStatus.Pending)
            {
                row.ReviewStatus = ImportRowReviewStatus.Accepted;
                row.ReviewedById = actor.Id;
                row.ReviewedAt = now;
            }

            if (existingUserMap.TryGetValue(row.Email, out var existingUser))
            {
                row.CreatedUser = null;
                row.CreatedUserId = null;
                if (row.MatchedUserId == null)
                {
                    row.MatchedUserId = existingUser.Id;
                }
                if (request.UpdateExistingProfiles && existingUser.Role == UserRole.Student)
                {
                    if (!string.IsNullOrWhiteSpace(row.FullName)) existingUser.FullName = row.FullName;
                    if (!string.IsNullOrWhiteSpace(row.Phone)) existingUser.Phone = row.Phone;
                    existingUser.UpdatedAt = now;
                    updatedCount++;
                }
                continue;
            }

            var (activationToken, activationTokenHash) = OneTimeToken.Create();
            var user = new User
            {
                FullName = row.FullName, Email = row.Email, Phone = row.Phone,
                Role = UserRole.Student, Status = UserStatus.Pending, PasswordHash = null,
                ActivationToken = activationTokenHash,
                ActivationTokenExpiresAt = now.Add(OneTimeToken.ActivationLifetime),
                CreatedAt = now,
                UpdatedAt = now
            };
            users.Add(user);
            row.CreatedUser = user;

            // This flow creates Pending accounts, which cannot sign in (Google included) until the
            // link activates them, so it sends the invitation, not the "account ready" email.
            var (userSubject, userBody) = EmailTemplates.AccountActivation(
                user.FullName, user.Email, _urlService.GetActivationUrl(activationToken));

            outboxJobs.Add(new OutboxEmailJob
            {
                ToEmail = user.Email,
                Subject = userSubject,
                Body = userBody,
                ExpiresAt = user.ActivationTokenExpiresAt, // the link is useless afterwards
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
                }
                if (outboxJobs.Count > 0)
                {
                    _context.OutboxEmailJobs.AddRange(outboxJobs);
                }
                await _context.SaveChangesAsync(transactionToken);
            }, cancellationToken);
        }
        catch (DbUpdateConcurrencyException exception)
        {
            throw new ConflictException("The batch was reviewed by another request. Refresh and try again.", exception, "IMPORT_CHANGED");
        }

        if (outboxJobs.Count > 0)
        {
            _outboxProcessor.Trigger();
        }

        return await _context.ImportBatches.AsNoTracking().Where(item => item.Id == batch.Id)
            .Select(ImportBatchProjection.Detail).SingleAsync(cancellationToken);
    }
}
