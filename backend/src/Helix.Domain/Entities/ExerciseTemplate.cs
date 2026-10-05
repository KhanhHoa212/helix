using Helix.Domain.Common;

namespace Helix.Domain.Entities;

public class ExerciseTemplate : BaseEntity
{
    public long OwnerId { get; set; }
    public string Title { get; set; } = string.Empty;
    public int SkillAreaId { get; set; }
    public int SchemaVersion { get; set; } = 1;
    public string? DraftJson { get; set; }
    public string? PagesJson { get; set; }
    public string? QuestionImagesJson { get; set; }
    public string? SourceKey { get; set; }
    public string? SourceName { get; set; }
    public string? SourceSha256 { get; set; }
    public string Status { get; set; } = "draft";
    public string? Failure { get; set; }
    public DateTimeOffset? ProcessingStartedAt { get; set; }

    public virtual User Owner { get; set; } = null!;
    public virtual SkillArea SkillArea { get; set; } = null!;
}
