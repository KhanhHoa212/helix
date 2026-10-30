using Helix.Domain.Enums;

namespace Helix.Application.Features.Programs.DTOs;

public record ProgramDto(
    long Id,
    string Name,
    string? Description,
    ProgramStatus Status,
    DateOnly? StartDate,
    DateOnly? EndDate,
    long? CoordinatorId,
    string? CoordinatorName,
    string? HopeSchoolLink,
    int CoursesCount,
    int ClassesCount,
    int TotalCapacity,
    int ActiveEnrollmentsCount,
    int UpcomingSessionsCount,
    int ClassesMissingMentorCount,
    int ClassesMissingScheduleCount,
    DateTimeOffset CreatedAt,
    DateTimeOffset UpdatedAt,
    Helix.Application.Features.Classes.Common.AcademicTimeProgress TimeProgress = Helix.Application.Features.Classes.Common.AcademicTimeProgress.NotScheduled
);
