using Helix.Domain.Common;
using Helix.Domain.Enums;

namespace Helix.Domain.Entities;

/// <summary>
/// Logical question bank. 3 bank types share one schema (Placement/Class/Practice).
/// Maps to DB table: question_banks
/// </summary>
public class QuestionBank : BaseEntity
{
    public string Name { get; set; } = string.Empty;

    public BankType Type { get; set; }

    public long OwnerId { get; set; }

    public long? ClassId { get; set; }

    public long? ProgramId { get; set; }

    public bool IsLocked { get; set; }

    // Navigation properties
    public virtual User Owner { get; set; } = null!;

    public virtual Class? Class { get; set; }

    public virtual Program? Program { get; set; }

    public virtual ICollection<Question> Questions { get; set; } = new List<Question>();

    public virtual ICollection<Assessment> Assessments { get; set; } = new List<Assessment>();
}
