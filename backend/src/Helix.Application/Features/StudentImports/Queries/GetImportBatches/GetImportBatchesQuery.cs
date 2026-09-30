using Helix.Application.Common.Responses;
using Helix.Application.Features.StudentImports.DTOs;
using Helix.Domain.Enums;
using MediatR;

namespace Helix.Application.Features.StudentImports.Queries.GetImportBatches;

public record GetImportBatchesQuery(
    ImportBatchStatus? Status = null, string? SearchTerm = null, int PageNumber = 1, int PageSize = 20)
    : IRequest<PagedResponse<ImportBatchSummaryDto>>;
