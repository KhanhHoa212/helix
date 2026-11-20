namespace Helix.Domain.Enums;

/// <summary>
/// Mentor review gate for AI essay feedback. Students only ever see the content a mentor
/// approved (optionally edited); the raw AI output stays mentor-only.
/// </summary>
public enum AiFeedbackReviewStatus
{
    Pending = 0,
    Approved = 1
}
