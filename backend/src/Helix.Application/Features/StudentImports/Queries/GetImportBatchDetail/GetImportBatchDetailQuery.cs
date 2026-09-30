using Helix.Application.Features.StudentImports.DTOs;
using MediatR;

namespace Helix.Application.Features.StudentImports.Queries.GetImportBatchDetail;

public record GetImportBatchDetailQuery(long BatchId) : IRequest<ImportBatchDetailDto>;
