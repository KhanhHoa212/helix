using Helix.Domain.Enums;

namespace Helix.Application.Features.Assessments.DTOs;

public record AssessmentDto(
    long Id,
    string Title,
    AssessmentPurpose Purpose,
    AssessmentStatus Status,
    long BankId,
    long? ClassId,
    int TimeLimitMinutes,
    int MaxAttempts,
    int QuestionCount,
    DateTimeOffset CreatedAt,
    DateTimeOffset UpdatedAt);

public record AssessmentDetailDto(
    long Id,
    string Title,
    string? Description,
    AssessmentPurpose Purpose,
    AssessmentStatus Status,
    long BankId,
    long? ClassId,
    int TimeLimitMinutes,
    int MaxAttempts,
    decimal ElementaryThreshold,
    decimal IntermediateThreshold,
    DateTimeOffset? Deadline,
    DateTimeOffset UpdatedAt,
    IReadOnlyList<AssessmentQuestionDto> Questions);

public record AssessmentQuestionDto(
    long QuestionId,
    int SkillAreaId,
    CourseLevel Level,
    QuestionType Type,
    string Content,
    decimal Points,
    int Order,
    IReadOnlyList<AssessmentOptionDto> Options);

public record AssessmentOptionDto(long Id, string Content, int Order);

public record AttemptQuestionDto(
    long QuestionId,
    int SkillAreaId,
    QuestionType Type,
    string Content,
    decimal Points,
    int Order,
    IReadOnlyList<AssessmentOptionDto> Options);

public record AttemptResultDto(
    long AttemptId,
    long AssessmentId,
    decimal TotalScore,
    decimal MaxScore,
    decimal Percent,
    CourseLevel SuggestedLevel,
    CefrLevel CefrLevel,
    IReadOnlyDictionary<int, SkillScoreDto> SkillScores,
    bool AnswersRevealed);

public record SkillScoreDto(decimal Earned, decimal Max, decimal Percent);
