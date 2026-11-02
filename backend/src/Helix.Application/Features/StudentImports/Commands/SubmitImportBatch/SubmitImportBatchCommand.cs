using Helix.Application.Common.Security;
using Helix.Application.Features.StudentImports.DTOs;
using MediatR;

namespace Helix.Application.Features.StudentImports.Commands.SubmitImportBatch;

public record SubmitImportBatchCommand(
    Guid ClientRequestId,
    long ClassId,
    string? FileName,
    List<SubmitImportBatchRow> Rows)
    : IRequest<ImportBatchSummaryDto>, IAuditableCommand
{
    public SubmitImportBatchCommand(Guid clientRequestId, string? fileName, List<SubmitImportBatchRow> rows)
        : this(clientRequestId, 0, fileName, rows)
    {
    }

    public string AuditAction => "StudentImport.Submitted";
    public string AuditEntityType => "ImportBatch";
    public string AuditDetails => "Student list submitted for review.";
}

public record SubmitImportBatchRow(int SourceRowNumber, string FullName, string Email, string? Phone);
