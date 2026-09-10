namespace Helix.Domain.Entities;

/// <summary>
/// File uploaded by student as part of a submission.
/// Maps to DB table: submission_files
/// </summary>
public class SubmissionFile
{
    public long Id { get; set; }

    public long SubmissionId { get; set; }

    public string FileName { get; set; } = string.Empty;

    public string FileUrl { get; set; } = string.Empty;

    public long? FileSize { get; set; }

    // Navigation properties
    public virtual Submission Submission { get; set; } = null!;
}
