using Helix.Application.Features.Classes.DTOs;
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
    IReadOnlyList<ClassScheduleSlotDto>? ScheduleSlots,
    int ActiveEnrollmentsCount,
    int SessionsCount,
    int UpcomingSessionsCount,
    DateOnly? NextSessionDate,
    TimeOnly? NextSessionStartTime
);

public record CourseReadinessIssueDto(
    long ClassId,
    string ClassName,
    bool MissingMentor,
    bool MissingSchedule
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
    int ClassesCount,
    int TotalCapacity,
    int ActiveEnrollmentsCount,
    int SessionsCount,
    int UpcomingSessionsCount,
    int OperationalClassesCount,
    int AssignedMentorsCount,
    int ScheduledClassesCount,
    int ClassesMissingMentorCount,
    int ClassesMissingScheduleCount,
    IReadOnlyList<ClassSummaryDto> Classes,
    IReadOnlyList<CourseReadinessIssueDto> ReadinessIssues,
    ProgramStatus ProgramStatus = ProgramStatus.Draft,
    DateOnly? ProgramStartDate = null,
    DateOnly? ProgramEndDate = null
);
