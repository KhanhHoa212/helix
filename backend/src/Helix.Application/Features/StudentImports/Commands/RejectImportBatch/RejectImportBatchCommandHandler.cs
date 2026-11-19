using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.StudentImports.DTOs;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.StudentImports.Commands.RejectImportBatch;

public class RejectImportBatchCommandHandler : IRequestHandler<RejectImportBatchCommand, ImportBatchDetailDto>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;
    private readonly IDateTimeService _clock;
    private readonly IAuditScope _auditScope;

    public RejectImportBatchCommandHandler(
        IApplicationDbContext context, ICurrentUserService currentUser, IDateTimeService clock, IAuditScope auditScope)
    {
        _context = context;
        _currentUser = currentUser;
        _clock = clock;
        _auditScope = auditScope;
    }

    public async Task<ImportBatchDetailDto> Handle(RejectImportBatchCommand request, CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(_context, _currentUser, cancellationToken);
        StudentImportAccess.RequireReviewer(actor);
        var batch = await _context.ImportBatches.Include(item => item.Rows)
            .SingleOrDefaultAsync(item => item.Id == request.BatchId, cancellationToken)
            ?? throw new NotFoundException(nameof(ImportBatch), request.BatchId, "IMPORT_BATCH_NOT_FOUND");
        if (batch.Status != ImportBatchStatus.Pending || batch.UpdatedAt != request.ExpectedUpdatedAt)
            throw new ConflictException("The batch has already been reviewed or changed. Refresh and try again.", "IMPORT_CHANGED");

        batch.Status = ImportBatchStatus.Rejected;
        batch.ReviewedById = actor.Id;
        batch.ReviewedAt = new DateTimeOffset(_clock.UtcNow);
        batch.RejectionReason = request.RejectionReason.Trim();
        foreach (var row in batch.Rows)
        {
            row.PendingEmail = null;
            if (row.ReviewStatus == ImportRowReviewStatus.Pending)
            {
                row.ReviewStatus = ImportRowReviewStatus.Rejected;
                row.RejectionReason = batch.RejectionReason;
                row.ReviewedById = actor.Id;
                row.ReviewedAt = batch.ReviewedAt;
            }
        }
        _auditScope.Enrich(batch.Id.ToString(), $"Student rows: {batch.TotalRecords}; status: Rejected. Reason: {batch.RejectionReason}");
        try
        {
            await _context.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateConcurrencyException exception)
        {
            throw new ConflictException("The batch was reviewed by another request. Refresh and try again.", exception, "IMPORT_CHANGED");
        }

        return await _context.ImportBatches.AsNoTracking().Where(item => item.Id == batch.Id)
            .Select(ImportBatchProjection.Detail).SingleAsync(cancellationToken);
    }
}
