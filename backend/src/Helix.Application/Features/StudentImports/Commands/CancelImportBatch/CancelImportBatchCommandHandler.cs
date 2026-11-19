using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.StudentImports.DTOs;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.StudentImports.Commands.CancelImportBatch;

public class CancelImportBatchCommandHandler : IRequestHandler<CancelImportBatchCommand, ImportBatchDetailDto>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;
    private readonly IAuditScope _auditScope;
    private readonly IAppNotificationPublisher _publisher;

    public CancelImportBatchCommandHandler(
        IApplicationDbContext context,
        ICurrentUserService currentUser,
        IAuditScope auditScope,
        IAppNotificationPublisher publisher)
    {
        _context = context;
        _currentUser = currentUser;
        _auditScope = auditScope;
        _publisher = publisher;
    }

    public async Task<ImportBatchDetailDto> Handle(CancelImportBatchCommand request, CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(_context, _currentUser, cancellationToken);
        StudentImportAccess.RequireRepresentative(actor);

        var batch = await _context.ImportBatches.Include(item => item.Rows)
            .SingleOrDefaultAsync(item => item.Id == request.BatchId, cancellationToken)
            ?? throw new NotFoundException(nameof(ImportBatch), request.BatchId, "IMPORT_BATCH_NOT_FOUND");

        // All Hope School accounts share one dataset: any representative may cancel
        // any pending Hope School batch, regardless of who submitted it.
        if (batch.Status != ImportBatchStatus.Pending || batch.UpdatedAt != request.ExpectedUpdatedAt)
            throw new ConflictException("The batch has already been processed or changed. Refresh and try again.", "IMPORT_CHANGED");

        batch.Status = ImportBatchStatus.Cancelled;
        foreach (var row in batch.Rows)
        {
            row.PendingEmail = null;
            if (row.ReviewStatus == ImportRowReviewStatus.Pending)
            {
                row.ReviewStatus = ImportRowReviewStatus.Skipped;
                row.RejectionReason = "Cancelled by Hope School representative";
            }
        }

        _auditScope.Enrich(batch.Id.ToString(), $"Student rows: {batch.TotalRecords}; status: Cancelled by Hope School representative.");

        // The Coordinators were told when this list was submitted; tell them it no longer needs a
        // review. Saved with the status change, so a failed or conflicting cancel notifies nobody.
        var className = batch.ClassId is long classId
            ? await _context.Classes.AsNoTracking()
                .Where(item => item.Id == classId)
                .Select(item => item.Name)
                .FirstOrDefaultAsync(cancellationToken)
            : null;
        var coordinatorIds = await _context.Users.AsNoTracking()
            .Where(user => user.Role == UserRole.Coordinator && user.Status == UserStatus.Active)
            .Select(user => user.Id)
            .ToListAsync(cancellationToken);
        var senderName = string.IsNullOrWhiteSpace(actor.FullName) ? "Đại diện Hope School" : actor.FullName.Trim();
        _publisher.EnqueueMany(
            coordinatorIds,
            NotificationType.Enrollment,
            "Danh sách học viên đã bị huỷ",
            $"{senderName} đã huỷ danh sách #{batch.Id} ({batch.TotalRecords} học viên) cho lớp {className ?? "chưa xác định"}. Danh sách không còn cần duyệt.",
            "/coordinator/import-reviews");

        try
        {
            await _context.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateConcurrencyException exception)
        {
            throw new ConflictException("The batch was modified by another request. Refresh and try again.", exception, "IMPORT_CHANGED");
        }

        await _publisher.DispatchQueuedRealtimeAsync(cancellationToken);

        return await _context.ImportBatches.AsNoTracking().Where(item => item.Id == batch.Id)
            .Select(ImportBatchProjection.Detail).SingleAsync(cancellationToken);
    }
}
