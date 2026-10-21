namespace Helix.Application.Features.Audit.DTOs;

/// <summary>
/// Audit trail row. Never exposes UserAgent raw beyond admin scope —
/// the endpoint itself is AdminOnly (Policies.AdminOnly).
/// </summary>
public record AuditLogDto(
    long Id,
    string Action,
    string? EntityType,
    string? EntityId,
    string? EntityName,
    string? EntityEmail,
    long? ActorUserId,
    string? ActorName,
    string? ActorEmail,
    string? Details,
    string? IpAddress,
    DateTimeOffset CreatedAt);
