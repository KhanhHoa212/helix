using Helix.Domain.Common;

namespace Helix.Domain.Entities;

public class ContentStimulus : BaseEntity
{
    public string StimulusKey { get; set; } = "";
    public long BankId { get; set; }
    public string Kind { get; set; } = "Reading";
    public long? OriginStimulusId { get; set; }
    public string Status { get; set; } = "Draft";
    public virtual QuestionBank Bank { get; set; } = null!;
}
