using Helix.Domain.Enums;

namespace Helix.Application.Features.Courses.DTOs;

public record ClassSummaryDto(
    long Id,
    string Name,
    short Capacity,
    ClassStatus Status,
    long? MentorId,
    string? MentorName,
    DateOnly? StartDate,
    DateOnly? EndDate,
    string? SchedulePattern,
    int ActiveEnrollmentsCount,
    int SessionsCount,
    int UpcomingSessionsCount,
    DateOnly? NextSessionDate,
    TimeOnly? NextSessionStartTime
);

public record CourseDetailDto(
    long Id,
    long ProgramId,
    string? ProgramName,
    string Name,
    CourseLevel Level,
    string? Goal,
    string? Description,
    CourseStatus Status,
    DateTimeOffset CreatedAt,
    DateTimeOffset UpdatedAt,
    IReadOnlyList<ClassSummaryDto> Classes
);
