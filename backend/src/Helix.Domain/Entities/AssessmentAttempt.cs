using Helix.Domain.Common;
using Helix.Domain.Enums;

namespace Helix.Domain.Entities;

/// <summary>
/// One student's attempt at an assessment.
/// Maps to DB table: assessment_attempts
/// </summary>
public class AssessmentAttempt : BaseEntity
{
    public long AssessmentId { get; set; }

    public long StudentId { get; set; }

    public short AttemptNumber { get; set; } = 1;

    public AttemptStatus Status { get; set; } = AttemptStatus.InProgress;

    public DateTimeOffset StartedAt { get; set; } = DateTimeOffset.UtcNow;

    public DateTimeOffset? SubmittedAt { get; set; }

    public decimal TotalScore { get; set; }

    public decimal MaxScore { get; set; }

    public decimal Percent { get; set; }

    // Navigation properties
    public virtual Assessment Assessment { get; set; } = null!;

    public virtual User Student { get; set; } = null!;

    public virtual ICollection<AttemptAnswer> Answers { get; set; } = new List<AttemptAnswer>();

    public virtual AssessmentResult? Result { get; set; }
}
