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
    bool IsStaged,
    DateTimeOffset CreatedAt,
    DateTimeOffset UpdatedAt,
    long? StudentAttemptId = null,
    AttemptStatus? StudentAttemptStatus = null,
    long? ProgramId = null,
    string? ProgramName = null);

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
    bool IsStaged,
    decimal BranchThreshold,
    DateTimeOffset? Deadline,
    DateTimeOffset UpdatedAt,
    IReadOnlyList<AssessmentQuestionDto> Questions,
    long? ProgramId = null,
    string? ProgramName = null);

public record AssessmentQuestionDto(
    long QuestionId,
    int SkillAreaId,
    CourseLevel Level,
    QuestionType Type,
    string Content,
    decimal Points,
    int Order,
    short Stage,
    bool HasAudio,
    string? AudioTranscript,
    int AllowedPlays,
    IReadOnlyList<AssessmentOptionDto> Options,
    string? AudioStorageKey = null,
    DateTimeOffset UpdatedAt = default);

// IsCorrect is populated only by coordinator/mentor assessment-detail queries.
// Student attempt endpoints leave it null to avoid leaking answers.
public record AssessmentOptionDto(long Id, string Content, int Order, bool? IsCorrect = null);

public record AttemptQuestionDto(
    long QuestionId,
    int SkillAreaId,
    QuestionType Type,
    string Content,
    decimal Points,
    int Order,
    bool HasAudio,
    int AllowedPlays,
    IReadOnlyList<AssessmentOptionDto> Options,
    IReadOnlyList<long>? SelectedOptionIds = null);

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
