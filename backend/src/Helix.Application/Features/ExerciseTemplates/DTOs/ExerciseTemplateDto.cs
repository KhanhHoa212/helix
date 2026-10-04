namespace Helix.Application.Features.ExerciseTemplates.DTOs;

public record ExerciseTemplateDto(
    long Id,
    string Title,
    int SkillAreaId,
    string SkillAreaName,
    string Status,
    int QuestionCount,
    DateTimeOffset CreatedAt,
    DateTimeOffset UpdatedAt,
    string? Failure = null);

public record ExerciseTemplateDetailDto(
    long Id,
    string Title,
    int SkillAreaId,
    string SkillAreaName,
    string Status,
    int QuestionCount,
    string? DraftJson,
    string? PagesJson,
    string? QuestionImagesJson,
    string? SourceName,
    DateTimeOffset CreatedAt,
    DateTimeOffset UpdatedAt,
    string? Failure = null);
