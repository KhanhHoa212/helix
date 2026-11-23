using Helix.Domain.Common;

namespace Helix.Domain.Entities;

public class QuestionVersionOption : BaseEntity
{
    public long QuestionVersionId { get; set; }
    public string OptionKey { get; set; } = "";
    public string Content { get; set; } = "";
    public bool IsCorrect { get; set; }
    public int DisplayOrder { get; set; }
    public long? LegacyOptionId { get; set; }
    public virtual QuestionContentVersion QuestionVersion { get; set; } = null!;
}
