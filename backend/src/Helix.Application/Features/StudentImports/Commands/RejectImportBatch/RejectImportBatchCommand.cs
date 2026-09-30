using Helix.Application.Common.Security;
using Helix.Application.Features.StudentImports.DTOs;
using MediatR;

namespace Helix.Application.Features.StudentImports.Commands.RejectImportBatch;

public record RejectImportBatchCommand(long BatchId, DateTimeOffset ExpectedUpdatedAt, string RejectionReason)
    : IRequest<ImportBatchDetailDto>, IAuditableCommand
{
    public string AuditAction => "StudentImport.Rejected";
    public string AuditEntityType => "ImportBatch";
    public string AuditEntityId => BatchId.ToString();
}
