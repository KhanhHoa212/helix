namespace Helix.Domain.Entities;

public class ClassMaterial
{
    public long ClassId { get; set; }
    public long MaterialId { get; set; }
    public long AttachedBy { get; set; }
    public DateTimeOffset AttachedAt { get; set; } = DateTimeOffset.UtcNow;
    public virtual Class Class { get; set; } = null!;
    public virtual Material Material { get; set; } = null!;
}
