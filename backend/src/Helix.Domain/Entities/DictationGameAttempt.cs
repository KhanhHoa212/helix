using Helix.Domain.Common;

namespace Helix.Domain.Entities;

public class DictationGameAttempt : BaseEntity
{
    public long StudentId { get; set; }

    public long DeckId { get; set; }

    public string GameMode { get; set; } = "ListenAndType";

    public string PlayStyle { get; set; } = "Challenge";

    public string BlankStrategy { get; set; } = "QuickFill";

    public int TotalItems { get; set; }

    public int CorrectItems { get; set; }

    public int AccuracyPercent { get; set; }

    public int ScoreXp { get; set; }

    public int MaxCombo { get; set; }

    public int StarsEarned { get; set; }

    public string RankGrade { get; set; } = "C";

    public int DurationSeconds { get; set; }

    public int HintsUsedCount { get; set; }

    public int HeartsRemaining { get; set; }

    public bool IsCompleted { get; set; } = true;

    public string? ItemResultsJson { get; set; }

    public DateTimeOffset CompletedAt { get; set; }

    public virtual User Student { get; set; } = null!;

    public virtual PracticeDeck Deck { get; set; } = null!;
}
