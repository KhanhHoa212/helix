namespace Helix.Domain.Entities;

/// <summary>School-wide daily slots. Class plans and dated sessions keep their saved times.</summary>
public class TimetableConfiguration
{
    public int Id { get; set; } = 1;
    public Guid Version { get; set; } = Guid.NewGuid();
    public List<TimetableSlot> Slots { get; set; } = [];
}

public record TimetableSlot(int Number, TimeOnly StartTime, TimeOnly EndTime);
