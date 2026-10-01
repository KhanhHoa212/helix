namespace Helix.Application.Features.Classes.DTOs;

public record RebuildSessionsResult(
    int CancelledSessionsCount,
    int CreatedSessionsCount
);
