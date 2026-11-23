using Helix.Domain.Common;

namespace Helix.Domain.Entities;

public class QuestionSetVersion : BaseEntity
{
    public string SetKey { get; set; } = "";
    public int VersionNumber { get; set; } = 1;
    public long BankId { get; set; }
    public long? StimulusVersionId { get; set; }
    public string Title { get; set; } = "";
    public string Instructions { get; set; } = "";
    public string ReviewStatus { get; set; } = "Draft";
    public string EligibilityStatus { get; set; } = "Unvalidated";
    public string ContentHash { get; set; } = "";
    public DateTimeOffset? SealedAt { get; set; }
    public bool IsCurrentForSelection { get; set; }
    public long CreatedBy { get; set; }
    public DateTimeOffset? DeletedAt { get; set; }
    public long? DeletedBy { get; set; }
    public virtual ICollection<QuestionSetItem> Items { get; set; } = new List<QuestionSetItem>();
}
