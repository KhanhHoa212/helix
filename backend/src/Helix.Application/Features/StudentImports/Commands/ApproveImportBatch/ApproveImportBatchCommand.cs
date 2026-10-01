using Helix.Application.Common.Security;
using Helix.Application.Features.StudentImports.DTOs;
using MediatR;

namespace Helix.Application.Features.StudentImports.Commands.ApproveImportBatch;

public record ApproveImportBatchCommand(
    long BatchId,
    DateTimeOffset ExpectedUpdatedAt,
    bool UpdateExistingProfiles = false)
    : IRequest<ImportBatchDetailDto>, IAuditableCommand
{
    public string AuditAction => "StudentImport.Approved";
    public string AuditEntityType => "ImportBatch";
    public string AuditEntityId => BatchId.ToString();
}
