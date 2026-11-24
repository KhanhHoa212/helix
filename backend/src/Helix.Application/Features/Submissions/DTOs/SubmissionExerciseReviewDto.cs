namespace Helix.Application.Features.Submissions.DTOs;

public record StudentQuestionFeedbackDto(
    string Explanation,
    string? SelectedOptionExplanation = null,
    string? CommonMisconceptions = null,
    string? RelatedKnowledge = null,
    string? Translation = null
);

public record SubmissionExerciseQuestionReviewDto(
    string QuestionId,
    string Kind,
    string Prompt,
    decimal Points,
    decimal? EarnedPoints,
    bool? IsCorrect,
    string? StudentAnswer,
    string Status, // "Evaluated" | "PendingMentor"
    StudentQuestionFeedbackDto? Feedback
);

public record SubmissionExerciseReviewDto(
    long SubmissionId,
    long AssignmentId,
    short AttemptNumber,
    decimal? EarnedPoints,
    decimal PossiblePoints,
    DateTimeOffset? SubmittedAt,
    bool RequiresManualGrading,
    IReadOnlyList<SubmissionExerciseQuestionReviewDto> Questions,
    bool ScoreVisible = true,
    bool FeedbackVisible = true, decimal? OfficialScore = null, string? SubmissionStatus = null, string? MentorFeedback = null
);

