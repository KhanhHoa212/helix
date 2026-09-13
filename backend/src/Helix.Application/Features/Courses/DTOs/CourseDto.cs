using Helix.Domain.Enums;

namespace Helix.Application.Features.Courses.DTOs;

public record CourseDto(
    long Id,
    long ProgramId,
    string? ProgramName,
    string Name,
    CourseLevel Level,
    string? Goal,
    string? Description,
    CourseStatus Status,
    int ClassesCount,
    DateTimeOffset CreatedAt,
    DateTimeOffset UpdatedAt
);
