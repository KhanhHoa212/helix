using Helix.Application.Common.Security;
using Helix.Application.Features.StudentImports.DTOs;
using MediatR;

namespace Helix.Application.Features.StudentImports.Commands.SubmitImportBatch;

public record SubmitImportBatchCommand(
    Guid ClientRequestId, string? FileName, List<SubmitImportBatchRow> Rows)
    : IRequest<ImportBatchSummaryDto>, IAuditableCommand
{
    public string AuditAction => "StudentImport.Submitted";
    public string AuditEntityType => "ImportBatch";
    public string AuditDetails => "Student list submitted for review.";
}

public record SubmitImportBatchRow(int SourceRowNumber, string FullName, string Email, string? Phone);
