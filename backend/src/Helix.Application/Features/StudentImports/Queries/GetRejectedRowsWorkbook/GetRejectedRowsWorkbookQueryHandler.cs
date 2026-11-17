using ClosedXML.Excel;
using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Users.Queries.GenerateImportTemplate;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.StudentImports.Queries.GetRejectedRowsWorkbook;

public class GetRejectedRowsWorkbookQueryHandler(
    IApplicationDbContext context,
    ICurrentUserService currentUser) : IRequestHandler<GetRejectedRowsWorkbookQuery, GenerateImportTemplateResult>
{
    public async Task<GenerateImportTemplateResult> Handle(GetRejectedRowsWorkbookQuery request, CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(context, currentUser, cancellationToken);
        // Same shared-dataset rule as the batch detail: any representative, coordinator or admin may read.
        StudentImportAccess.RequireReader(actor);

        var batchExists = await context.ImportBatches.AsNoTracking()
            .AnyAsync(b => b.Id == request.BatchId, cancellationToken);
        if (!batchExists)
            throw new NotFoundException(nameof(ImportBatch), request.BatchId, "IMPORT_BATCH_NOT_FOUND");

        var rejected = await context.ImportBatchRows.AsNoTracking()
            .Where(r => r.ImportBatchId == request.BatchId && r.ReviewStatus == ImportRowReviewStatus.Rejected)
            .OrderBy(r => r.SourceRowNumber)
            .ThenBy(r => r.Id)
            .Select(r => new { r.FullName, r.Email, r.Phone })
            .ToListAsync(cancellationToken);

        if (rejected.Count == 0)
            throw new ConflictException("This list has no rejected students to submit again.", "IMPORT_NO_REJECTED_ROWS");

        var template = ImportTemplateXlsxBuilder.Build(requiresApproval: true, request.Language);
        using var input = new MemoryStream(template);
        using var workbook = new XLWorkbook(input);
        var sheet = workbook.Worksheet("Students");

        // Drop the template's sample/note rows, keep the header row and its styling.
        var lastUsed = sheet.LastRowUsed()?.RowNumber() ?? 1;
        if (lastUsed >= 2)
            sheet.Range(2, 1, lastUsed, 3).Clear(XLClearOptions.Contents);

        for (var i = 0; i < rejected.Count; i++)
        {
            var row = i + 2;
            sheet.Cell(row, 1).SetValue(rejected[i].FullName);
            sheet.Cell(row, 2).SetValue(rejected[i].Email);
            // Text, so leading zeros and "+84" survive in Excel.
            sheet.Cell(row, 3).Style.NumberFormat.Format = "@";
            sheet.Cell(row, 3).SetValue(rejected[i].Phone ?? string.Empty);
        }

        using var output = new MemoryStream();
        workbook.SaveAs(output);
        return new GenerateImportTemplateResult(
            output.ToArray(),
            ImportTemplateXlsxBuilder.ContentType,
            $"student_list_{request.BatchId}_rejected.xlsx");
    }
}
