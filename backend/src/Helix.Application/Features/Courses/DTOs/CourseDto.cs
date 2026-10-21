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
    DateTimeOffset UpdatedAt,
    int TotalCapacity = 0,
    int ActiveEnrollmentsCount = 0,
    int SessionsCount = 0,
    int UpcomingSessionsCount = 0,
    int ClassesMissingMentorCount = 0,
    int ClassesMissingScheduleCount = 0,
    DateOnly? NextSessionDate = null,
    TimeOnly? NextSessionStartTime = null,
    int OperationalClassesCount = 0,
    ProgramStatus ProgramStatus = ProgramStatus.Draft,
    DateOnly? ProgramStartDate = null,
    DateOnly? ProgramEndDate = null
);
