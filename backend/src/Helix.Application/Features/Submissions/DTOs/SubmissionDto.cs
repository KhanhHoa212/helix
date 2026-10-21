using Helix.Domain.Enums;

namespace Helix.Application.Features.Submissions.DTOs;

public record SubmissionFileDto(long Id, string FileName, long? FileSize);

public record SubmissionGradeDto(
    long Id,
    decimal Score,
    string Feedback,
    string? ChangeReason,
    DateTimeOffset GradedAt);

public record SubmissionDto(
    long Id,
    long AssignmentId,
    string AssignmentTitle,
    long StudentId,
    string StudentName,
    short AttemptNumber,
    string? TextResponse,
    DateTimeOffset? SubmittedAt,
    SubmissionStatus Status,
    IReadOnlyList<SubmissionFileDto> Files,
    SubmissionGradeDto? CurrentGrade,
    DateTimeOffset CreatedAt,
    DateTimeOffset UpdatedAt)
{
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)]
    public decimal? ExerciseSuggestedScore { get; init; }
}
