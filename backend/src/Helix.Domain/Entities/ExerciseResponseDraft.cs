using Helix.Domain.Common;

namespace Helix.Domain.Entities;

public class ExerciseResponseDraft : BaseEntity
{
    public long AssignmentId { get; set; }
    public long StudentId { get; set; }
    public string AnswersJson { get; set; } = "[]";
}
