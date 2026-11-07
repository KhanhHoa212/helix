using Helix.Domain.Common;

namespace Helix.Domain.Entities;

public class QuestionContentVersion : BaseEntity
{
    public long QuestionId { get; set; }
    public long BankId { get; set; }
    public long? SupersedesVersionId { get; set; }
    public DateTimeOffset? SealedAt { get; set; }
    public bool IsCurrentForSelection { get; set; }
    public int SkillAreaId { get; set; }
    public int VersionNumber { get; set; } = 1;
    public long FamilyId { get; set; }
    public long? StimulusVersionId { get; set; }
    public long? SourceSegmentId { get; set; }
    public long? ContentJobId { get; set; }
    public string Type { get; set; } = "SingleChoice";
    public string Prompt { get; set; } = "";
    public string Instructions { get; set; } = "";
    public string? TargetCefr { get; set; }
    public string? LegacyCourseLevel { get; set; }
    public int PayloadSchemaVersion { get; set; } = 1;
    public string PayloadJson { get; set; } = "{}";
    public string GradingPolicyVersion { get; set; } = "objective-v1";
    public decimal MaxPoints { get; set; } = 1m;
    public string ExplanationJson { get; set; } = "{}";
    public string OriginKind { get; set; } = "Manual";
    public string ContentHash { get; set; } = "";
    public string ReviewStatus { get; set; } = "Draft";
    public string EligibilityStatus { get; set; } = "Unvalidated";
    public DateTimeOffset? DeletedAt { get; set; }
    public long? DeletedBy { get; set; }
    public string DuplicateFingerprint { get; set; } = "";
    public long CreatedBy { get; set; }
    public virtual Question Question { get; set; } = null!;
    public virtual QuestionFamily Family { get; set; } = null!;
    public virtual ICollection<QuestionVersionOption> Options { get; set; } = new List<QuestionVersionOption>();
    public virtual ICollection<QuestionObjectiveLink> Objectives { get; set; } = new List<QuestionObjectiveLink>();
}
