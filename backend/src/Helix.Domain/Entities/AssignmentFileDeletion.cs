namespace Helix.Domain.Entities;

// Durable cleanup for files removed from assignments, exercises or submissions.
public class AssignmentFileDeletion
{
    public long Id { get; set; }
    public string StorageKey { get; set; } = string.Empty;
    public DateTimeOffset RetryAt { get; set; }
}
