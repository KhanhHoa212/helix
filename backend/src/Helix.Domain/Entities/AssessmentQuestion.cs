namespace Helix.Domain.Entities;

/// <summary>
/// N-N link between assessments and reusable questions.
/// Maps to DB table: assessment_questions
/// </summary>
public class AssessmentQuestion
{
    public long AssessmentId { get; set; }

    public long QuestionId { get; set; }

    public int Order { get; set; }

    public decimal? PointsOverride { get; set; }

    /// <summary>Multistage routing: 1 = routing stage, 2 = easy branch, 3 = hard branch.</summary>
    public short Stage { get; set; } = 1;

    // Navigation properties
    public virtual Assessment Assessment { get; set; } = null!;

    public virtual Question Question { get; set; } = null!;
}
