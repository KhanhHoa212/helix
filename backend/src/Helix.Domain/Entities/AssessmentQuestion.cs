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

    // Navigation properties
    public virtual Assessment Assessment { get; set; } = null!;

    public virtual Question Question { get; set; } = null!;
}
