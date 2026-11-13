using Helix.Domain.Common;

namespace Helix.Domain.Entities;

public class QuestionSetItem : BaseEntity
{
    public long SetVersionId { get; set; }
    public long QuestionVersionId { get; set; }
    public long BankId { get; set; }
    public int DisplayOrder { get; set; }
    public virtual QuestionSetVersion SetVersion { get; set; } = null!;
    public virtual QuestionContentVersion QuestionVersion { get; set; } = null!;
}
