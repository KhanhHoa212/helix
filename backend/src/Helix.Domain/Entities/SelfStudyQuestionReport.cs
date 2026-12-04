namespace Helix.Domain.Entities;

/// <summary>A student's report that a self-study question looks wrong. One per student per question.</summary>
public class SelfStudyQuestionReport
{
    public long Id { get; set; }
    public long ItemId { get; set; }
    public long StudentId { get; set; }
    public long QuestionVersionId { get; set; }

    /// <summary>A reason code (wrong answer, ambiguous, bad explanation, typo, other).</summary>
    public string Reason { get; set; } = "";

    public string? Note { get; set; }

    /// <summary>Open or Resolved.</summary>
    public string Status { get; set; } = "";

    public long? ResolvedBy { get; set; }
    public DateTimeOffset? ResolvedAt { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
}
