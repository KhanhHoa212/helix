using Helix.Domain.Common;

namespace Helix.Domain.Entities;

public class AssignmentExercise : BaseEntity
{
    public long AssignmentId { get; set; }
    public string SourceKey { get; set; } = string.Empty;
    public string SourceName { get; set; } = string.Empty;
    public string SourceSha256 { get; set; } = string.Empty;
    public string Status { get; set; } = "queued";
    public string? Failure { get; set; }
    public DateTimeOffset? ProcessingStartedAt { get; set; }
    public string? PagesJson { get; set; }
    public string? DraftJson { get; set; }
    public string? QuestionImagesJson { get; set; }
    public DateTimeOffset? ApprovedAt { get; set; }
    public long? ApprovedBy { get; set; }
    public virtual Assignment Assignment { get; set; } = null!;
}
