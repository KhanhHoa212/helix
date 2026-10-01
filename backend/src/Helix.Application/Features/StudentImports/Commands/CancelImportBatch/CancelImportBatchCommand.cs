using Helix.Application.Common.Security;
using Helix.Application.Features.StudentImports.DTOs;
using MediatR;

namespace Helix.Application.Features.StudentImports.Commands.CancelImportBatch;

public record CancelImportBatchCommand(long BatchId, DateTimeOffset ExpectedUpdatedAt)
    : IRequest<ImportBatchDetailDto>, IAuditableCommand
{
    public string AuditAction => "StudentImport.Cancelled";
    public string AuditEntityType => "ImportBatch";
    public string AuditEntityId => BatchId.ToString();
}
