using Helix.Domain.Common;

namespace Helix.Domain.Entities;

public class QuestionObjectiveLink : BaseEntity
{
    public long QuestionVersionId { get; set; }
    public long ObjectiveId { get; set; }
    public bool IsPrimary { get; set; }
    public virtual QuestionContentVersion QuestionVersion { get; set; } = null!;
}
