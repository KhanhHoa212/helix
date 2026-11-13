using Helix.Domain.Common;

namespace Helix.Domain.Entities;

public class QuestionFamily : BaseEntity
{
    public string Code { get; set; } = "";
    public string ProtectedPurpose { get; set; } = "None";
}
