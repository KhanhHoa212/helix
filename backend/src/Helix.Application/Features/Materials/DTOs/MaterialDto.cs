using Helix.Domain.Enums;

namespace Helix.Application.Features.Materials.DTOs;

public record MaterialDto(
    long Id,
    string Title,
    string? Description,
    FileType FileType,
    long? FileSize,
    int SkillAreaId,
    string SkillAreaName,
    MaterialLevel Level,
    long? ClassId,
    long UploadedBy,
    DateTimeOffset CreatedAt)
{
    public long? FolderId { get; init; }
    public bool IsShared { get; init; }
    public bool IsAttachedToClass { get; init; }
    public DateTimeOffset UpdatedAt { get; init; }
    public bool IsArchived { get; init; }
}
