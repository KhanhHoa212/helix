using Helix.Domain.Common;

namespace Helix.Domain.Entities;

public class ResponseSelectedOption : BaseEntity
{
    public long ResponseId { get; set; }
    public long QuestionVersionId { get; set; }
    public string OptionKey { get; set; } = "";
}
