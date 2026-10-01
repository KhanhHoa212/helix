using Helix.Application.Common.Responses;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.StudentImports.DTOs;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.StudentImports.Queries.GetImportBatches;

public class GetImportBatchesQueryHandler : IRequestHandler<GetImportBatchesQuery, PagedResponse<ImportBatchSummaryDto>>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;

    public GetImportBatchesQueryHandler(IApplicationDbContext context, ICurrentUserService currentUser)
    {
        _context = context;
        _currentUser = currentUser;
    }

    public async Task<PagedResponse<ImportBatchSummaryDto>> Handle(GetImportBatchesQuery request, CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(_context, _currentUser, cancellationToken);
        StudentImportAccess.RequireReader(actor);
        var query = _context.ImportBatches.AsNoTracking();
        if (actor.Role == UserRole.HopeSchoolRepresentative)
            query = query.Where(batch => batch.SubmittedById == actor.Id);
        if (request.Status.HasValue)
            query = query.Where(batch => batch.Status == request.Status.Value);
        if (!string.IsNullOrWhiteSpace(request.SearchTerm))
        {
            var search = request.SearchTerm.Trim().ToLowerInvariant();
            query = query.Where(batch => (batch.FileName != null && batch.FileName.ToLower().Contains(search))
                || batch.SubmittedBy.FullName.ToLower().Contains(search));
        }

        var count = await query.CountAsync(cancellationToken);
        // Calculate in long to avoid integer overflow from arbitrary PageNumber input.
        var offset = (long)(request.PageNumber - 1) * request.PageSize;
        var items = offset >= count ? [] : await query
            .OrderByDescending(batch => batch.CreatedAt).ThenByDescending(batch => batch.Id)
            .Skip((int)offset).Take(request.PageSize)
            .Select(ImportBatchProjection.Summary).ToListAsync(cancellationToken);
        return new PagedResponse<ImportBatchSummaryDto>
        {
            Items = items, TotalCount = count, PageNumber = request.PageNumber, PageSize = request.PageSize
        };
    }
}
