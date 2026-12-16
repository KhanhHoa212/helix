namespace Helix.Domain.Entities;

/// <summary>
/// The single planned maintenance window (singleton row, Id = 1). Times are UTC; both are null
/// when no window is planned. Maps to DB table: maintenance_schedules
/// </summary>
public class MaintenanceSchedule
{
    public int Id { get; set; } = 1;
    public DateTime? StartsAt { get; set; }
    public DateTime? EndsAt { get; set; }
    public string? Message { get; set; }

    /// <summary>Concurrency token, replaced on every save.</summary>
    public Guid Version { get; set; } = Guid.NewGuid();
    public DateTime UpdatedAt { get; set; }
    public long? UpdatedByUserId { get; set; }
    public User? UpdatedByUser { get; set; }
}
