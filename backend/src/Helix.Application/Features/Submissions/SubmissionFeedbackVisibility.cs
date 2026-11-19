using Helix.Domain.Enums;

namespace Helix.Application.Features.Submissions;

/// <summary>
/// The single rule for what a viewer of a submission may see. Every endpoint that returns
/// scores or feedback for a submission (exercise review, AI essay feedback) must use it, so
/// one assignment setting never means two different things on two screens.
/// </summary>
public readonly record struct SubmissionFeedbackVisibility(bool IsPrivileged, bool ScoreVisible, bool FeedbackVisible)
{
    /// <param name="isPrivileged">Assigned mentor or admin: sees everything, including raw AI output.</param>
    public static SubmissionFeedbackVisibility For(
        bool isPrivileged,
        SubmissionStatus status,
        bool showScoreImmediately,
        bool showFeedbackImmediately)
    {
        var isReturned = status == SubmissionStatus.Returned;
        var scoreVisible = isPrivileged || showScoreImmediately || isReturned;
        // Feedback explains why an answer is right or wrong, which reveals the score;
        // it is therefore never shown while the score is hidden.
        var feedbackVisible = isPrivileged || (scoreVisible && (showFeedbackImmediately || isReturned));
        return new SubmissionFeedbackVisibility(isPrivileged, scoreVisible, feedbackVisible);
    }

    /// <summary>
    /// AI essay feedback reaches a student only when feedback is visible AND a mentor approved it.
    /// </summary>
    public bool StudentMaySeeAiEssayFeedback(AiFeedbackReviewStatus reviewStatus) =>
        FeedbackVisible && reviewStatus == AiFeedbackReviewStatus.Approved;
}
