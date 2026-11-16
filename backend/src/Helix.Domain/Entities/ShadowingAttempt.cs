namespace Helix.Domain.Entities;

/// <summary>
/// One scored try at repeating a sentence from a YouTube listening lesson (shadowing).
/// Only scores are kept: the recording itself is not stored.
/// </summary>
public class ShadowingAttempt
{
    public long Id { get; set; }
    public long StudentId { get; set; }
    public User Student { get; set; } = null!;

    /// <summary>Lesson and segment ids come from the lesson catalog the frontend ships with.</summary>
    public string LessonId { get; set; } = string.Empty;
    public string SegmentId { get; set; } = string.Empty;

    public int AttemptNumber { get; set; }
    public int OverallScore { get; set; }
    public int CompletenessScore { get; set; }
    public bool Passed { get; set; }

    public DateTimeOffset CreatedAt { get; set; }
}
