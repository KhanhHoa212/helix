namespace Helix.Domain.Entities;

/// <summary>
/// One sitting with a vocabulary lesson's flashcards. Active time only grows while the
/// student keeps interacting, so an open tab earns nothing.
/// </summary>
public class VocabStudySession
{
    public Guid Id { get; set; }
    public long StudentId { get; set; }
    public int ListNo { get; set; }
    public int LessonNo { get; set; }
    /// <summary>Vietnam calendar day the session belongs to.</summary>
    public DateOnly StudyDate { get; set; }
    public int ActiveSeconds { get; set; }
    /// <summary>Whole active minutes that count toward coins after the per-lesson daily cap.</summary>
    public int RewardedMinutes { get; set; }
    /// <summary>Minutes already turned into pond coins.</summary>
    public int PaidMinutes { get; set; }
    public DateTimeOffset StartedAt { get; set; }
    public DateTimeOffset LastActivityAt { get; set; }
}
