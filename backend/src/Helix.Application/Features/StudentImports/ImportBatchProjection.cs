using System.Linq.Expressions;
using Helix.Application.Features.StudentImports.DTOs;
using Helix.Domain.Entities;

namespace Helix.Application.Features.StudentImports;

internal static class ImportBatchProjection
{
    public static readonly Expression<Func<ImportBatch, ImportBatchSummaryDto>> Summary = batch =>
        new ImportBatchSummaryDto(
            batch.Id, batch.FileName, batch.Status, batch.TotalRecords,
            batch.SubmittedById, batch.SubmittedBy.FullName, batch.CreatedAt, batch.UpdatedAt,
            batch.ReviewedById, batch.ReviewedBy == null ? null : batch.ReviewedBy.FullName,
            batch.ReviewedAt, batch.RejectionReason);

    public static readonly Expression<Func<ImportBatch, ImportBatchDetailDto>> Detail = batch =>
        new ImportBatchDetailDto(
            batch.Id, batch.FileName, batch.Status, batch.TotalRecords,
            batch.SubmittedById, batch.SubmittedBy.FullName, batch.CreatedAt, batch.UpdatedAt,
            batch.ReviewedById, batch.ReviewedBy == null ? null : batch.ReviewedBy.FullName,
            batch.ReviewedAt, batch.RejectionReason,
            batch.Rows.OrderBy(row => row.SourceRowNumber).ThenBy(row => row.Id)
                .Select(row => new ImportBatchRowDto(row.Id, row.SourceRowNumber, row.FullName,
                    row.Email, row.Phone, row.CreatedUserId)).ToList());
}
