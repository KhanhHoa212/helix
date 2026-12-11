namespace Helix.Domain.Entities;

/// <summary>
/// A question or reply exchanged between an enrolled student and their class mentor.
/// Maps to DB table: class_messages
/// </summary>
public class ClassMessage
{
    public long Id { get; set; }

    public long ClassId { get; set; }

    /// <summary>The enrolled student who owns this 1-on-1 Q&amp;A thread with the class mentor.</summary>
    public long StudentId { get; set; }

    /// <summary>The user who sent this specific message (either the student or the class mentor).</summary>
    public long SenderId { get; set; }

    /// <summary>Optional session context (e.g. "Session 11") tagged on the question.</summary>
    public long? SessionId { get; set; }

    public string Content { get; set; } = string.Empty;

    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;

    public DateTimeOffset? ReadAt { get; set; }

    // Navigation properties
    public virtual Class Class { get; set; } = null!;
    public virtual User Student { get; set; } = null!;
    public virtual User Sender { get; set; } = null!;
    public virtual Session? Session { get; set; }
    public virtual ICollection<ClassMessageAttachment> Attachments { get; set; } = new List<ClassMessageAttachment>();
}
