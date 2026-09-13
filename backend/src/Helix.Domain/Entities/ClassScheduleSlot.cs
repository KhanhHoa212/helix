namespace Helix.Domain.Entities;

/// <summary>
/// Structured time slot for a class recurring on a specific day of the week.
/// </summary>
public record ClassScheduleSlot
{
    public DayOfWeek DayOfWeek { get; init; }
    public TimeOnly StartTime { get; init; }
    public TimeOnly EndTime { get; init; }

    public ClassScheduleSlot() { }

    public ClassScheduleSlot(DayOfWeek dayOfWeek, TimeOnly startTime, TimeOnly endTime)
    {
        DayOfWeek = dayOfWeek;
        StartTime = startTime;
        EndTime = endTime;
    }
}
