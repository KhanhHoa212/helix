using Helix.Domain.Common;

namespace Helix.Domain.Entities;

public class QuestionTopicLink : BaseEntity
{
    public long QuestionVersionId { get; set; }
    public long TopicId { get; set; }
}
