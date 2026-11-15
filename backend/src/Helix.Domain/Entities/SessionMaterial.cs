namespace Helix.Domain.Entities;

/// <summary>
/// Reusable material attached to a teaching session. The R2 object remains owned by Material.
/// </summary>
public class SessionMaterial
{
    public long SessionId { get; set; }
    public long MaterialId { get; set; }
    public short DisplayOrder { get; set; }
    public bool IsPostSession { get; set; }
    public long AttachedBy { get; set; }
    public DateTimeOffset AttachedAt { get; set; } = DateTimeOffset.UtcNow;

    public virtual Session Session { get; set; } = null!;
    public virtual Material Material { get; set; } = null!;
    public virtual User Attacher { get; set; } = null!;
}
