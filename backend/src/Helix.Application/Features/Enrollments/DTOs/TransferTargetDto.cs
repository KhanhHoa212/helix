using Helix.Application.Features.Classes.DTOs;

namespace Helix.Application.Features.Enrollments.DTOs;

public record TransferTargetDto(
    long Id,
    string Name,
    string? MentorName,
    short Capacity,
    int ActiveEnrollmentsCount,
    DateOnly? StartDate,
    DateOnly? EndDate,
    string? SchedulePattern,
    IReadOnlyList<ClassScheduleSlotDto>? ScheduleSlots
);
