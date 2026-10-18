using Helix.Application.Common.Responses;
using Helix.Application.Features.Enrollments.DTOs;
using MediatR;

namespace Helix.Application.Features.Enrollments.Queries.GetTransferTargets;

public record GetTransferTargetsQuery(
    long SourceClassId,
    long StudentId,
    string? Search = null,
    int PageNumber = 1,
    int PageSize = 20
) : IRequest<PagedResponse<TransferTargetDto>>;
