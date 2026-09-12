namespace Helix.Application.Features.Grades.DTOs;

public record GradeDto(
    long Id,
    long SubmissionId,
    decimal Score,
    string Feedback,
    bool IsCurrent,
    string? ChangeReason,
    long GradedBy,
    DateTimeOffset GradedAt);
