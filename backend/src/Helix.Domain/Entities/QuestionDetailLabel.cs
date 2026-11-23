using Helix.Domain.Common;

namespace Helix.Domain.Entities;

/// <summary>
/// Optional free-form display label bound to a question across versions.
/// Editable in place without unsealing approved content versions.
/// </summary>
public class QuestionDetailLabel : IHasUpdatedAt
{
    public long QuestionId { get; set; }
    public long BankId { get; set; }
    public int SkillAreaId { get; set; }
    public string Label { get; set; } = "";
    public string LabelKey { get; set; } = "";
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
    public DateTimeOffset UpdatedAt { get; set; } = DateTimeOffset.UtcNow;
    public long? UpdatedBy { get; set; }
}

