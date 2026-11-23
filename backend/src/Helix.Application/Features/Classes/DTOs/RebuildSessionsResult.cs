namespace Helix.Application.Features.Classes.DTOs;

public record RebuildSessionsResult(
    int DeletedSessionsCount,
    int CreatedSessionsCount
);
