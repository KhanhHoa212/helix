namespace Helix.Domain.Entities;

/// <summary>
/// Reference file attached to an assignment by the creator.
/// Maps to DB table: assignment_attachments
/// </summary>
public class AssignmentAttachment
{
    public long Id { get; set; }

    public long AssignmentId { get; set; }

    public string FileName { get; set; } = string.Empty;

    public string FileUrl { get; set; } = string.Empty;

    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;

    // Navigation properties
    public virtual Assignment Assignment { get; set; } = null!;
}
