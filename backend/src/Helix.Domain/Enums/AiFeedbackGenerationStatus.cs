namespace Helix.Domain.Enums;

/// <summary>
/// Status of the background AI feedback generation for a student submission.
/// </summary>
public enum AiFeedbackGenerationStatus
{
    Pending = 0,
    Processing = 1,
    Generated = 2,
    Failed = 3
}

