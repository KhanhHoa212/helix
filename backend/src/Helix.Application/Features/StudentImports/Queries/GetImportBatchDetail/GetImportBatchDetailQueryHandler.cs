using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.StudentImports.DTOs;
using Helix.Domain.Entities;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.StudentImports.Queries.GetImportBatchDetail;

public class GetImportBatchDetailQueryHandler : IRequestHandler<GetImportBatchDetailQuery, ImportBatchDetailDto>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;

    public GetImportBatchDetailQueryHandler(IApplicationDbContext context, ICurrentUserService currentUser)
    {
        _context = context;
        _currentUser = currentUser;
    }

    public async Task<ImportBatchDetailDto> Handle(GetImportBatchDetailQuery request, CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(_context, _currentUser, cancellationToken);
        StudentImportAccess.RequireReader(actor);
        // All Hope School accounts share one dataset: any representative may open
        // any Hope School batch detail, regardless of who submitted it.
        var query = _context.ImportBatches.AsNoTracking().Where(batch => batch.Id == request.BatchId);
        return await query.Select(ImportBatchProjection.Detail).SingleOrDefaultAsync(cancellationToken)
            ?? throw new NotFoundException(nameof(ImportBatch), request.BatchId, "IMPORT_BATCH_NOT_FOUND");
    }
}
