using Helix.Domain.Common;

namespace Helix.Domain.Entities;

public class LearningActivityVersion : BaseEntity
{
    public string ActivityKey { get; set; } = "";
    public int VersionNumber { get; set; } = 1;
    public long BankId { get; set; }
    public long? PrimaryObjectiveId { get; set; }
    public string Title { get; set; } = "";
    public string Instructions { get; set; } = "";
    public string PolicyJson { get; set; } = "{}";
    public string ReviewStatus { get; set; } = "Draft";
    public DateTimeOffset? SealedAt { get; set; }
    public string ContentHash { get; set; } = "";
    public bool IsCurrentForSelection { get; set; }
    public long CreatedBy { get; set; }
}
