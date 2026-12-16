using Helix.Application.Common.Security;
using MediatR;

namespace Helix.Application.Features.Audit.Commands.CreateAuditArchiveDownloadLink;

/// <summary>Mints a short-lived download link for a completed audit archive month; recorded in the audit trail.</summary>
public record CreateAuditArchiveDownloadLinkCommand(long ArchiveId) : IRequest<string>, IAuditableCommand
{
    public string AuditAction => "Audit.ArchiveDownloaded";

    public string? AuditEntityType => "AuditArchive";

    public string? AuditEntityId => ArchiveId.ToString();
}
