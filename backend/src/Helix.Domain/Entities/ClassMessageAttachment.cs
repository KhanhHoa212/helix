namespace Helix.Domain.Entities;

/// <summary>
/// File attached to a student–mentor class Q&amp;A message.
/// Maps to DB table: class_message_attachments
/// </summary>
public class ClassMessageAttachment
{
    public long Id { get; set; }

    public long MessageId { get; set; }

    public string FileName { get; set; } = string.Empty;

    /// <summary>Object storage key (never binary content or long-lived public URL).</summary>
    public string FileUrl { get; set; } = string.Empty;

    public string ContentType { get; set; } = string.Empty;

    public long FileSize { get; set; }

    // Navigation properties
    public virtual ClassMessage Message { get; set; } = null!;
}
