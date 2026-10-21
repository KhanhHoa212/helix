using Helix.Domain.Enums;

namespace Helix.Application.Features.Classes.DTOs;

public record SessionSummaryDto(
    long Id,
    long ClassId,
    DateOnly SessionDate,
    TimeOnly StartTime,
    TimeOnly EndTime,
    SessionStatus Status,
    string? MeetingLink,
    string? RecordingLink,
    string? Notes,
    string? Title = null,
    long? MentorId = null,
    string? MentorName = null
);

public record MentorSummaryDto(
    long Id,
    string FullName,
    string Email,
    string? Phone,
    string? AvatarUrl
);

public record ClassDetailDto(
    long Id,
    long CourseId,
    string CourseName,
    long ProgramId,
    string ProgramName,
    string Name,
    short Capacity,
    ClassStatus Status,
    MentorSummaryDto? Mentor,
    DateOnly? StartDate,
    DateOnly? EndDate,
    string? SchedulePattern,
    int ActiveEnrollmentsCount,
    int SessionsCount,
    int UpcomingSessionsCount,
    int CompletedSessionsCount,
    int CancelledSessionsCount,
    int NonCancelledSessionsCount,
    DateTimeOffset CreatedAt,
    DateTimeOffset UpdatedAt,
    IReadOnlyList<SessionSummaryDto> UpcomingSessions,
    IReadOnlyList<ClassScheduleSlotDto>? ScheduleSlots,
    bool CanDeletePermanently,
    ProgramStatus ProgramStatus = ProgramStatus.Draft,
    CourseStatus CourseStatus = CourseStatus.Active,
    bool HasDeliveryStarted = false,
    bool CanRebuildSessions = false,
    bool CanReassignMentor = false,
    bool CanGenerateSessions = false,
    DateOnly? ProgramStartDate = null,
    DateOnly? ProgramEndDate = null,
    bool MentorAvailable = false,
    Helix.Application.Features.Classes.Common.AcademicTimeProgress TimeProgress = Helix.Application.Features.Classes.Common.AcademicTimeProgress.NotScheduled,
    bool PeriodValid = false
);
