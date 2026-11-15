using Helix.Domain.Common;
using Helix.Domain.Enums;

namespace Helix.Domain.Entities;

/// <summary>
/// Student's submission attempt for an assignment.
/// Maps to DB table: submissions
/// </summary>
public class Submission : BaseEntity
{
    public long AssignmentId { get; set; }

    public long StudentId { get; set; }

    public short AttemptNumber { get; set; } = 1;

    public Guid? IdempotencyKey { get; set; }

    public string? RequestFingerprint { get; set; }

    public string? TextResponse { get; set; }
    public string? ExerciseAnswersJson { get; set; }
    public decimal? ExerciseSuggestedScore { get; set; }

    public DateTimeOffset? SubmittedAt { get; set; }

    public SubmissionStatus Status { get; set; } = SubmissionStatus.NotSubmitted;

    // Navigation properties
    public virtual Assignment Assignment { get; set; } = null!;

    public virtual User Student { get; set; } = null!;

    public virtual SubmissionAiFeedback? AiFeedback { get; set; }

    public virtual ICollection<SubmissionFile> Files { get; set; } = new List<SubmissionFile>();

    public virtual ICollection<Grade> Grades { get; set; } = new List<Grade>();

    public virtual ICollection<GradeComment> Comments { get; set; } = new List<GradeComment>();
}
