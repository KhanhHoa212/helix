using Helix.Application.Common.Responses;
using Helix.Application.Features.Audit.DTOs;
using MediatR;

namespace Helix.Application.Features.Audit.Queries.GetAuditLogArchives;

public record GetAuditLogArchivesQuery(int PageNumber = 1, int PageSize = 10)
    : IRequest<PagedResponse<AuditLogArchiveDto>>;
