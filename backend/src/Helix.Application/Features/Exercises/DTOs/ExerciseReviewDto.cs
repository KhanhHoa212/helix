namespace Helix.Application.Features.Exercises.DTOs;

public record ExerciseReviewPageDto(int Number, string Text, string Method, IReadOnlyList<string> Warnings, string ImageUrl);
public record ExerciseReviewDto(long AssignmentId, string Title, decimal MaxScore, string AssignmentStatus, bool Configured,
    string Status, string? Failure, string? SourceName, string? SourceSha256, DateTimeOffset? UpdatedAt,
    IReadOnlyList<ExerciseReviewPageDto> Pages, ExerciseDraftDto Draft, string? SourceUrl = null, DateTimeOffset? AssignmentUpdatedAt = null,
    bool HasSubmissions = false);
