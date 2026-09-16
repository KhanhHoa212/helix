using Helix.Domain.Common;
using Helix.Domain.Enums;

namespace Helix.Domain.Entities;

/// <summary>
/// Immutable result snapshot. Only Placement results feed class matching.
/// Maps to DB table: assessment_results
/// </summary>
public class AssessmentResult : BaseEntity
{
    public long AttemptId { get; set; }

    public long AssessmentId { get; set; }

    public long StudentId { get; set; }

    public decimal TotalScore { get; set; }

    public decimal MaxScore { get; set; }

    public decimal Percent { get; set; }

    public CourseLevel SuggestedLevel { get; set; }

    public CefrLevel CefrLevel { get; set; } = CefrLevel.A1;

    /// <summary>JSON: { skillAreaId: { earned, max, percent } }.</summary>
    public string SkillScores { get; set; } = "{}";

    public bool UsedForMatching { get; set; }

    // Navigation properties
    public virtual AssessmentAttempt Attempt { get; set; } = null!;

    public virtual Assessment Assessment { get; set; } = null!;

    public virtual User Student { get; set; } = null!;
}
