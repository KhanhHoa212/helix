using Helix.Application.Common.Security;
using Helix.Application.Features.StudentImports.DTOs;
using MediatR;

namespace Helix.Application.Features.StudentImports.Commands.ReviewImportBatch;

public record ReviewImportBatchCommand(
    long BatchId,
    DateTimeOffset ExpectedUpdatedAt,
    IReadOnlyList<ReviewImportBatchRowDecision> RowDecisions,
    string? DefaultRejectionReason = null
) : IRequest<ImportBatchDetailDto>, IAuditableCommand
{
    public string AuditAction => "StudentImport.Reviewed";
    public string AuditEntityType => "ImportBatch";
    public string AuditEntityId => BatchId.ToString();
}

public record ReviewImportBatchRowDecision(
    long RowId,
    bool Accept,
    bool UpdateName = false,
    bool UpdatePhone = false,
    string? RejectionReason = null);

