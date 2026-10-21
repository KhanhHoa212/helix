using Helix.Domain.Common;
using Helix.Domain.Enums;

namespace Helix.Domain.Entities;

/// <summary>
/// Assessment (Placement / ClassTest / Practice) assembled from bank questions.
/// Maps to DB table: assessments
/// </summary>
public class Assessment : BaseEntity
{
    public string Title { get; set; } = string.Empty;

    public string? Description { get; set; }

    public AssessmentPurpose Purpose { get; set; }

    public AssessmentStatus Status { get; set; } = AssessmentStatus.Draft;

    public long BankId { get; set; }

    public long? ClassId { get; set; }

    public long? ProgramId { get; set; }

    public int TimeLimitMinutes { get; set; }

    public int MaxAttempts { get; set; } = 1;

    public decimal? PassingScore { get; set; }

    public decimal ElementaryThreshold { get; set; } = 40;

    public decimal IntermediateThreshold { get; set; } = 70;

    /// <summary>Multistage (poor-man's CAT): stage 1 routes, stage 2/3 branch by score.</summary>
    public bool IsStaged { get; set; }

    /// <summary>Stage-1 percent needed to route to the hard branch (stage 3). Default 50.</summary>
    public decimal BranchThreshold { get; set; } = 50;

    public DateTimeOffset? Deadline { get; set; }

    public DateTimeOffset? RevealAnswersAfter { get; set; }

    public long CreatedBy { get; set; }

    // Navigation properties
    public virtual QuestionBank Bank { get; set; } = null!;

    public virtual Class? Class { get; set; }

    public virtual Program? Program { get; set; }

    public virtual User Creator { get; set; } = null!;

    public virtual ICollection<AssessmentQuestion> AssessmentQuestions { get; set; } = new List<AssessmentQuestion>();

    public virtual ICollection<AssessmentAttempt> Attempts { get; set; } = new List<AssessmentAttempt>();
}
