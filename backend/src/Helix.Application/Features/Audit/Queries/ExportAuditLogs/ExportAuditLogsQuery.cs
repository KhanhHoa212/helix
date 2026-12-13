using Helix.Application.Features.Audit.DTOs;
using MediatR;

namespace Helix.Application.Features.Audit.Queries.ExportAuditLogs;

public record ExportAuditLogsQuery(
    long? ActorUserId = null,
    string? Action = null,
    string? EntityType = null,
    DateTimeOffset? From = null,
    DateTimeOffset? To = null,
    string? SearchTerm = null,
    ExportFormat Format = ExportFormat.Csv,
    bool ExcludeSignIns = false
) : IRequest<ExportAuditLogsResult>;
