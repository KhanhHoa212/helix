using Helix.Application.Common.Responses;
using Helix.Application.Features.Audit.DTOs;
using MediatR;

namespace Helix.Application.Features.Audit.Queries.GetAuditLogs;

public record GetAuditLogsQuery(
    long? ActorUserId = null,
    string? Action = null,
    string? EntityType = null,
    DateTimeOffset? From = null,
    DateTimeOffset? To = null,
    int PageNumber = 1,
    int PageSize = 20,
    string? SearchTerm = null,
    bool ExcludeSignIns = false
) : IRequest<PagedResponse<AuditLogDto>>;
