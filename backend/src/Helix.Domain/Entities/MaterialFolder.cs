namespace Helix.Domain.Entities;

public class MaterialFolder
{
    public long Id { get; set; }
    public string Name { get; set; } = string.Empty;
    public string NormalizedName { get; set; } = string.Empty;
    // Zero is the shared library. Positive values identify a mentor's private library.
    public long LibraryOwnerId { get; set; }
    public long? ParentId { get; set; }
    public long CreatedBy { get; set; }
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
    public virtual MaterialFolder? Parent { get; set; }
}
