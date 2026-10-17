namespace Helix.Application.Features.Classes.DTOs;

/// <summary>A proposed timetable, reviewed before configuration and sessions change atomically.</summary>
public record ClassScheduleConfigurationDto(DateOnly StartDate, DateOnly EndDate,
    List<ClassScheduleSlotDto> Slots);
