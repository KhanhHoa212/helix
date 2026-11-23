using Helix.Domain.Enums;

namespace Helix.Domain.Entities;

/// <summary>
/// Learning material (PDF, video, link) categorized by skill area and level.
/// Maps to DB table: materials
/// </summary>
public class Material : Helix.Domain.Common.IHasUpdatedAt
{
    public long Id { get; set; }

    public string Title { get; set; } = string.Empty;

    public string? Description { get; set; }

    public FileType FileType { get; set; }

    public string FileUrl { get; set; } = string.Empty;

    public long? FileSize { get; set; }

    public int SkillAreaId { get; set; }

    public MaterialLevel Level { get; set; } = MaterialLevel.All;

    public long? ClassId { get; set; }

    public long? FolderId { get; set; }
    public long? LibraryOwnerId { get; set; }
    public string? ContentHash { get; set; }
    public string? NormalizedName { get; set; }
    public virtual MaterialFolder? Folder { get; set; }
    public virtual ICollection<ClassMaterial> ClassMaterials { get; set; } = new List<ClassMaterial>();

    public long UploadedBy { get; set; }

    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
    public DateTimeOffset UpdatedAt { get; set; } = DateTimeOffset.UtcNow;
    public DateTimeOffset? ArchivedAt { get; set; }
    public long? ArchivedBy { get; set; }

    // Navigation properties
    public virtual SkillArea SkillArea { get; set; } = null!;

    public virtual Class? Class { get; set; }

    public virtual User Uploader { get; set; } = null!;

    public virtual ICollection<SessionMaterial> SessionMaterials { get; set; } = new List<SessionMaterial>();
}
