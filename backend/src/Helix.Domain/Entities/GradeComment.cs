namespace Helix.Domain.Entities;

/// <summary>
/// Comment on a graded submission by any authorized user.
/// Maps to DB table: grade_comments
/// </summary>
public class GradeComment
{
    public long Id { get; set; }

    public long SubmissionId { get; set; }

    public long UserId { get; set; }

    public string CommentText { get; set; } = string.Empty;

    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;

    // Navigation properties
    public virtual Submission Submission { get; set; } = null!;

    public virtual User User { get; set; } = null!;
}
