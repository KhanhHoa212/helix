using Helix.Domain.Enums;

namespace Helix.Application.Features.Audit.DTOs;

/// <summary>One archived audit-log month. The storage key is deliberately not exposed.</summary>
public record AuditLogArchiveDto(
    long Id,
    string Period,
    DateTimeOffset PeriodStart,
    DateTimeOffset PeriodEnd,
    AuditLogArchiveStatus Status,
    int? RowCount,
    long? ByteSize,
    DateTimeOffset? CompletedAt);
