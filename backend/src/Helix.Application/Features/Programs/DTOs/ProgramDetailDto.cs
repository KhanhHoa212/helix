using Helix.Domain.Enums;

namespace Helix.Application.Features.Programs.DTOs;

public record CourseSummaryDto(
    long Id,
    string Name,
    CourseLevel Level,
    CourseStatus Status,
    string? Goal,
    int ClassesCount,
    int TotalCapacity,
    int ActiveEnrollmentsCount,
    int SessionsCount,
    int UpcomingSessionsCount,
    int ClassesMissingMentorCount,
    int ClassesMissingScheduleCount,
    DateOnly? NextSessionDate,
    TimeOnly? NextSessionStartTime
);

public record ProgramDetailDto(
    long Id,
    string Name,
    string? Description,
    ProgramStatus Status,
    DateOnly? StartDate,
    DateOnly? EndDate,
    long? CoordinatorId,
    string? CoordinatorName,
    string? HopeSchoolLink,
    DateTimeOffset CreatedAt,
    DateTimeOffset UpdatedAt,
    int ClassesCount,
    int TotalCapacity,
    int ActiveEnrollmentsCount,
    int SessionsCount,
    int UpcomingSessionsCount,
    int ClassesMissingMentorCount,
    int ClassesMissingScheduleCount,
    DateOnly? NextSessionDate,
    TimeOnly? NextSessionStartTime,
    IReadOnlyList<CourseSummaryDto> Courses
);
