using Helix.Domain.Common;

namespace Helix.Domain.Entities;

/// <summary>
/// Student's answer for one question within an attempt.
/// Maps to DB table: attempt_answers
/// </summary>
public class AttemptAnswer : BaseEntity
{
    public long AttemptId { get; set; }

    public long QuestionId { get; set; }

    /// <summary>JSON array of selected option ids.</summary>
    public string SelectedOptionIds { get; set; } = "[]";

    public bool IsCorrect { get; set; }

    public decimal ScoreAwarded { get; set; }

    // Navigation properties
    public virtual AssessmentAttempt Attempt { get; set; } = null!;

    public virtual Question Question { get; set; } = null!;
}
