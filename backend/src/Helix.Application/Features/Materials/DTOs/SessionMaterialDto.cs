namespace Helix.Application.Features.Materials.DTOs;

public record SessionMaterialDto(MaterialDto Material, short DisplayOrder, DateTimeOffset AttachedAt)
{
    public bool IsPostSession { get; init; }
}
