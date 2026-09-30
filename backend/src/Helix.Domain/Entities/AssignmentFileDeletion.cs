namespace Helix.Domain.Entities;

// Durable storage cleanup after the assignment and its dependent rows are deleted.
public class AssignmentFileDeletion
{
    public long Id { get; set; }
    public string StorageKey { get; set; } = string.Empty;
    public DateTimeOffset RetryAt { get; set; }
}
