using Helix.Domain.Enums;

namespace Helix.Application.Features.Classes.DTOs;

public record ClassDto(
    long Id,
    long CourseId,
    string CourseName,
    long ProgramId,
    string ProgramName,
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
    DateTimeOffset CreatedAt,
    DateTimeOffset UpdatedAt,
    IReadOnlyList<ClassScheduleSlotDto>? ScheduleSlots = null,
    int UpcomingSessionsCount = 0,
    DateOnly? NextSessionDate = null,
    TimeOnly? NextSessionStartTime = null,
    Helix.Application.Features.Classes.Common.AcademicTimeProgress TimeProgress = Helix.Application.Features.Classes.Common.AcademicTimeProgress.NotScheduled,
    IReadOnlyList<Helix.Application.Features.Classes.Common.ClassSetupIssueFilter>? SetupIssues = null
);
