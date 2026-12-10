using Helix.Domain.Common;

namespace Helix.Domain.Entities;

public class PracticeDeck : BaseEntity
{
    public string Slug { get; set; } = string.Empty;

    public string Title { get; set; } = string.Empty;

    public string Description { get; set; } = string.Empty;

    public string Category { get; set; } = "DailyLife";

    public string CefrLevel { get; set; } = "A1";

    public string GradeBand => CefrLevel.Trim().ToUpperInvariant() switch
    {
        "A1" => "Cap1",
        "B1" or "B2" or "C1" or "C2" => "Cap3",
        _ => "Cap2"
    };

    public string TopicTag { get; set; } = string.Empty;

    public int EstimatedMinutes { get; set; } = 3;

    public int SortOrder { get; set; }

    public string Source { get; set; } = "System";

    public long? OwnerStudentId { get; set; }

    public bool IsPublished { get; set; } = true;

    public virtual User? OwnerStudent { get; set; }

    public virtual ICollection<PracticeItem> Items { get; set; } = new List<PracticeItem>();

    public virtual ICollection<DictationGameAttempt> Attempts { get; set; } = new List<DictationGameAttempt>();
}
