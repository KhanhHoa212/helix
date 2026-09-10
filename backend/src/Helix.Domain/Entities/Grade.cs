namespace Helix.Domain.Entities;

/// <summary>
/// Grade entry with history support (IsCurrent flag for versioning).
/// Maps to DB table: grades
/// </summary>
public class Grade
{
    public long Id { get; set; }

    public long SubmissionId { get; set; }

    public decimal Score { get; set; }

    public string Feedback { get; set; } = string.Empty;

    public bool IsCurrent { get; set; } = true;

    public string? ChangeReason { get; set; }

    public long GradedBy { get; set; }

    public DateTimeOffset GradedAt { get; set; } = DateTimeOffset.UtcNow;

    // Navigation properties
    public virtual Submission Submission { get; set; } = null!;

    public virtual User Grader { get; set; } = null!;
}
