namespace Helix.Domain.Entities;

/// <summary>How well a student knows one TOEIC word, fed by graded test answers.</summary>
public class VocabWordProgress
{
    public long StudentId { get; set; }
    /// <summary>Stable word key: "{list}-{order}".</summary>
    public string WordKey { get; set; } = string.Empty;
    public int CorrectCount { get; set; }
    public int WrongCount { get; set; }
    /// <summary>Correct answers in a row; two or more counts as remembered.</summary>
    public int Streak { get; set; }
    public DateTimeOffset LastSeenAt { get; set; }
}
