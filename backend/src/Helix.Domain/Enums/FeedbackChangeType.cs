namespace Helix.Domain.Enums;

/// <summary>
/// Type of modification recorded in feedback version history (FR-07).
/// </summary>
public enum FeedbackChangeType
{
    AiGenerated = 0,
    MentorEdited = 1,
    Approved = 2,
    Rejected = 3,
    Regenerated = 4,
    NeedsReview = 5
}

