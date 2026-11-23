using Helix.Domain.Common;

namespace Helix.Domain.Entities;

public class LearningObjective : BaseEntity
{
    public string Code { get; set; } = "";
    public int SkillAreaId { get; set; }
    public long? ParentId { get; set; }
    public string LabelEn { get; set; } = "";
    public string LabelVi { get; set; } = "";
    public bool IsActive { get; set; } = true;
}
