namespace Helix.Domain.Enums;

/// <summary>
/// Status of an exercise question's feedback and explanation review lifecycle.
/// </summary>
public enum QuestionFeedbackStatus
{
    Pending = 0,
    Approved = 1,
    Rejected = 2,
    NeedsReview = 3
}

