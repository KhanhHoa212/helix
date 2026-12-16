using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Audit.Archive;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Audit.Commands.CreateAuditArchiveDownloadLink;

public class CreateAuditArchiveDownloadLinkCommandHandler
    : IRequestHandler<CreateAuditArchiveDownloadLinkCommand, string>
{
    private readonly IApplicationDbContext _context;
    private readonly IFileStorageService _storage;
    private readonly IAuditScope _auditScope;

    public CreateAuditArchiveDownloadLinkCommandHandler(
        IApplicationDbContext context,
        IFileStorageService storage,
        IAuditScope auditScope)
    {
        _context = context;
        _storage = storage;
        _auditScope = auditScope;
    }

    public async Task<string> Handle(CreateAuditArchiveDownloadLinkCommand request, CancellationToken cancellationToken)
    {
        var archive = await _context.AuditLogArchives
            .AsNoTracking()
            .FirstOrDefaultAsync(a => a.Id == request.ArchiveId, cancellationToken);

        // Only a verified, completed month has a file worth handing out.
        if (archive is null || archive.Status != AuditLogArchiveStatus.Completed)
        {
            throw new NotFoundException("AuditArchive", request.ArchiveId);
        }

        _auditScope.Enrich(archive.Period, $"Period={archive.Period}");

        var (year, month) = AuditArchiveWindow.MonthOf(archive.PeriodStart);
        var url = await _storage.GetPresignedDownloadUrlAsync(
            archive.StorageKey, AuditArchiveWindow.FileName(year, month), cancellationToken: cancellationToken);

        await _context.SaveChangesAsync(cancellationToken);
        return url;
    }
}
