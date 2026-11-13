namespace Helix.Application.Features.AiFeedback.DTOs;

public record FeedbackCountSummaryDto(
    int Total,
    int Approved,
    int Pending,
    int Rejected,
    int NeedsReview
);

public record ExerciseFeedbackSummaryDto(
    long AssignmentId,
    FeedbackCountSummaryDto Summary,
    IReadOnlyList<FeedbackItemDto> Items
);

