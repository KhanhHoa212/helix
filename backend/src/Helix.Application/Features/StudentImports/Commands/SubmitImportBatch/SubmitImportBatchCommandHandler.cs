using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.StudentImports.DTOs;
using Helix.Domain.Entities;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.StudentImports.Commands.SubmitImportBatch;

public class SubmitImportBatchCommandHandler : IRequestHandler<SubmitImportBatchCommand, ImportBatchSummaryDto>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;
    private readonly IAuditScope _auditScope;

    public SubmitImportBatchCommandHandler(IApplicationDbContext context, ICurrentUserService currentUser, IAuditScope auditScope)
    {
        _context = context;
        _currentUser = currentUser;
        _auditScope = auditScope;
    }

    public async Task<ImportBatchSummaryDto> Handle(SubmitImportBatchCommand request, CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(_context, _currentUser, cancellationToken);
        StudentImportAccess.RequireRepresentative(actor);
        var fileName = string.IsNullOrWhiteSpace(request.FileName) ? null : request.FileName.Trim();
        var rows = request.Rows.OrderBy(row => row.SourceRowNumber).Select(row => row with
        {
            FullName = row.FullName.Trim(),
            Email = row.Email.Trim().ToLowerInvariant(),
            Phone = string.IsNullOrWhiteSpace(row.Phone) ? null : row.Phone.Trim()
        }).ToList();
        var payloadHash = Convert.ToHexString(SHA256.HashData(
            Encoding.UTF8.GetBytes(JsonSerializer.Serialize(new { FileName = fileName, Rows = rows }))));
        var replay = await FindReplayAsync(actor.Id, request.ClientRequestId, payloadHash, cancellationToken);
        if (replay is not null)
            return replay;

        var batch = new ImportBatch
        {
            SubmittedById = actor.Id,
            ClientRequestId = request.ClientRequestId,
            PayloadHash = payloadHash,
            FileName = fileName,
            TotalRecords = rows.Count,
            Rows = rows.Select(row => new ImportBatchRow
            {
                SourceRowNumber = row.SourceRowNumber, FullName = row.FullName,
                Email = row.Email, Phone = row.Phone, PendingEmail = row.Email
            }).ToList()
        };

        try
        {
            var emails = rows.Select(row => row.Email).ToList();
            if (await _context.Users.AsNoTracking().AnyAsync(user => emails.Contains(user.Email.ToLower()), cancellationToken))
                throw new ConflictException("A student email already has an account. Validate the file again before submitting.", "IMPORT_EMAIL_EXISTS");
            if (await _context.ImportBatchRows.AsNoTracking()
                    .AnyAsync(row => row.PendingEmail != null && emails.Contains(row.PendingEmail), cancellationToken))
                throw new ConflictException("A student email is already in a pending import. Validate the file again before submitting.", "IMPORT_EMAIL_PENDING");

            await _context.ExecuteInTransactionAsync(async transactionToken =>
            {
                _context.ImportBatches.Add(batch);
                await _context.SaveChangesAsync(transactionToken);
                // The generated batch ID and audit metadata commit in this same transaction.
                _auditScope.Enrich(batch.Id.ToString(), $"Student rows: {batch.TotalRecords}; status: Pending.");
                await _context.SaveChangesAsync(transactionToken);
            }, cancellationToken);
        }
        catch (ConflictException)
        {
            // A simultaneous retry can hit either the request-key or email-reservation constraint.
            // The failed transaction is rolled back before this read of the winning request.
            replay = await FindReplayAsync(actor.Id, request.ClientRequestId, payloadHash, cancellationToken);
            if (replay is not null)
                return replay;
            throw;
        }

        // Read persisted precision (PostgreSQL timestamps are microseconds) for the review token.
        return await _context.ImportBatches.AsNoTracking().Where(item => item.Id == batch.Id)
            .Select(ImportBatchProjection.Summary).SingleAsync(cancellationToken);
    }

    private async Task<ImportBatchSummaryDto?> FindReplayAsync(
        long submitterId, Guid requestId, string payloadHash, CancellationToken cancellationToken)
    {
        var existing = await _context.ImportBatches.AsNoTracking()
            .Where(batch => batch.SubmittedById == submitterId && batch.ClientRequestId == requestId)
            .Select(batch => new { batch.Id, batch.PayloadHash }).SingleOrDefaultAsync(cancellationToken);
        if (existing is null)
            return null;
        if (!string.Equals(existing.PayloadHash, payloadHash, StringComparison.Ordinal))
            throw new ConflictException("This request ID was already used for different data. Start a new submission.", "IMPORT_REQUEST_ID");
        return await _context.ImportBatches.AsNoTracking().Where(batch => batch.Id == existing.Id)
            .Select(ImportBatchProjection.Summary).SingleAsync(cancellationToken);
    }
}
