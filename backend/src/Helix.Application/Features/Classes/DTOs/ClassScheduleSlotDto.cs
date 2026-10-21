namespace Helix.Application.Features.Classes.DTOs;

public record ClassScheduleSlotDto(
    DayOfWeek DayOfWeek,
    TimeOnly StartTime,
    TimeOnly EndTime
);
