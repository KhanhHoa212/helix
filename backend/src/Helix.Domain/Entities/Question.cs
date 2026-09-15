using Helix.Domain.Common;
using Helix.Domain.Enums;

namespace Helix.Domain.Entities;

/// <summary>
/// Reusable question in the shared bank.
/// Maps to DB table: questions
/// </summary>
public class Question : BaseEntity
{
    public long BankId { get; set; }

    public int SkillAreaId { get; set; }

    public CourseLevel Level { get; set; }

    public QuestionType Type { get; set; } = QuestionType.SingleChoice;

    public string Content { get; set; } = string.Empty;

    public decimal Points { get; set; } = 1;

    public QuestionVisibility Visibility { get; set; } = QuestionVisibility.Public;

    public bool AllowPracticeReuse { get; set; }

    public long CreatedBy { get; set; }

    public bool IsActive { get; set; } = true;

    // Navigation properties
    public virtual QuestionBank Bank { get; set; } = null!;

    public virtual SkillArea SkillArea { get; set; } = null!;

    public virtual User Creator { get; set; } = null!;

    public virtual ICollection<QuestionOption> Options { get; set; } = new List<QuestionOption>();

    public virtual ICollection<AssessmentQuestion> AssessmentQuestions { get; set; } = new List<AssessmentQuestion>();
}
