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
    // Keep a single public constructor: this command is bound from the JSON request body,
    // and System.Text.Json cannot choose between several constructors (HTTP 500).

    public string AuditAction => "StudentImport.Submitted";
    public string AuditEntityType => "ImportBatch";
    public string AuditDetails => "Student list submitted for review.";
}

public record SubmitImportBatchRow(int SourceRowNumber, string FullName, string Email, string? Phone);
