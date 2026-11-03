using Helix.Domain.Common;

namespace Helix.Domain.Entities;

public class AttendanceExport : BaseEntity
{
    public long ClassId { get; set; }
    public long RequestedBy { get; set; }
    public long? StudentId { get; set; }
    public string? Search { get; set; }
    public DateOnly FromDate { get; set; }
    public DateOnly ToDate { get; set; }
    public string Language { get; set; } = "en";
    public string RequestKey { get; set; } = "";
    public string Status { get; set; } = "Queued";
    public DateTimeOffset? ProcessingStartedAt { get; set; }
    public string? StorageKey { get; set; }
    public string? FailureCode { get; set; }
    public int? RowCount { get; set; }
    public DateTimeOffset? ExpiresAt { get; set; }
}
