using Helix.Domain.Common;

namespace Helix.Domain.Entities;

public class StudentLearningPlan : BaseEntity
{
    public long StudentId { get; set; }
    public string Goal { get; set; } = "";
    public string Status { get; set; } = "Active";
    public string PreferencesJson { get; set; } = "{}";
    public string? BasisProfileRevision { get; set; }
    public long Revision { get; set; }
}
