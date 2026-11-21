using Helix.Domain.Common;

namespace Helix.Domain.Entities;

public class PracticeItem : BaseEntity
{
    public long DeckId { get; set; }

    public int OrderIndex { get; set; }

    public string EnglishText { get; set; } = string.Empty;

    public string VietnameseMeaning { get; set; } = string.Empty;

    public string? IpaTranscription { get; set; }

    public string? GrammarNote { get; set; }

    public string? HintsJson { get; set; }

    public string? FocusWordsJson { get; set; }

    public string DefaultVoiceName { get; set; } = "en-US-JennyNeural";

    public int DifficultyRank { get; set; } = 1;

    public virtual PracticeDeck Deck { get; set; } = null!;
}
