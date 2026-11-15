using Helix.Domain.Common;

namespace Helix.Domain.Entities;

/// <summary>A version-bound check is evidence for a reviewer, never an automatic approval.</summary>
public class ContentQualityCheck : BaseEntity
{
    public long? QuestionVersionId { get; set; }
    public long? SetVersionId { get; set; }
    public string ContentFingerprint { get; set; } = "";
    public string SourceFingerprint { get; set; } = "";
    public string PolicyVersion { get; set; } = "catalog-quality-v1";
    public string Model { get; set; } = "";
    public string PromptVersion { get; set; } = "catalog-review-v1";
    public string ExecutionStatus { get; set; } = "Pending";
    public string FindingsJson { get; set; } = "[]";
    public string? ErrorCode { get; set; }
    public long RequestedBy { get; set; }
    public DateTimeOffset? FinishedAt { get; set; }
}
