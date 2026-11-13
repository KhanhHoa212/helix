namespace Helix.Application.Features.Exercises.DTOs;

public record StudentExerciseDto(long AssignmentId, string Title, string? Instructions, DateTimeOffset Deadline,
    bool AcceptingAnswers, IReadOnlyList<StudentExerciseQuestionDto> Questions, IReadOnlyDictionary<string, string> ImageUrls,
    IReadOnlyList<ExerciseAnswerDto> Answers, DateTimeOffset? DraftUpdatedAt, long? SubmissionId, string? SubmissionStatus,
    DateTimeOffset? SubmissionUpdatedAt, DateTimeOffset ServerNow, bool CanWithdraw = false,
    bool ShowScoreImmediately = true, bool ShowFeedbackImmediately = true);
