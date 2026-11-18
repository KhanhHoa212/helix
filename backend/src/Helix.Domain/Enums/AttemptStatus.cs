namespace Helix.Domain.Enums;

public enum AttemptStatus
{
    InProgress = 0,
    Submitted = 1,
    Graded = 2,
    Expired = 3,
    /// <summary>The student quit a Placement test, or its time ran out before enough was answered to say anything. No
    /// result is saved. The answers already given are kept as evidence of what happened.</summary>
    Cancelled = 4
}
