namespace Helix.Application.Features.Materials.DTOs;

public record ClassSessionMaterialDto(
    long SessionId,
    MaterialDto Material,
    short DisplayOrder,
    DateTimeOffset AttachedAt)
{
    public bool IsPostSession { get; init; }
}
