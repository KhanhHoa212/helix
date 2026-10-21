using Helix.Domain.Common;

namespace Helix.Domain.Entities;

/// <summary>
/// Answer option for a question. IsCorrect is never exposed to students before submit.
/// Maps to DB table: question_options
/// </summary>
public class QuestionOption : BaseEntity
{
    public long QuestionId { get; set; }

    public string Content { get; set; } = string.Empty;

    public bool IsCorrect { get; set; }

    public int Order { get; set; }

    // Navigation properties
    public virtual Question Question { get; set; } = null!;
}
