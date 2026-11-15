using Helix.Domain.Common;
using Helix.Domain.Enums;

namespace Helix.Domain.Entities;

/// <summary>
/// Homework/assignment for a class with resubmission and late submission policies.
/// Maps to DB table: assignments
/// </summary>
public class Assignment : BaseEntity
{
    public long ClassId { get; set; }

    public long? SessionId { get; set; }

    public string Title { get; set; } = string.Empty;

    public string? Instructions { get; set; }

    public int SkillAreaId { get; set; }

    public DateTimeOffset Deadline { get; set; }

    public decimal MaxScore { get; set; } = 100.00m;

    public AssignmentStatus Status { get; set; } = AssignmentStatus.Draft;

    public bool AllowLateSubmission { get; set; }

    public decimal LatePenaltyPercent { get; set; }

    public bool AllowResubmission { get; set; }

    public short MaxResubmissionCount { get; set; }

    public short MaxSubmissionFiles { get; set; } = 1;

    public bool ShowScoreImmediately { get; set; } = true;

    public bool ShowFeedbackImmediately { get; set; } = true;

    public long CreatedBy { get; set; }

    public string? IdempotencyKey { get; set; }
    public DateTimeOffset? ScheduledPublishAt { get; set; }
    public long? ScheduledPublishBy { get; set; }
    public string? ScheduledContentHash { get; set; }
    public string? ScheduleFailure { get; set; }

    public virtual AssignmentExercise? Exercise { get; set; }

    // Navigation properties
    public virtual Class Class { get; set; } = null!;

    public virtual Session? Session { get; set; }

    public virtual SkillArea SkillArea { get; set; } = null!;

    public virtual User Creator { get; set; } = null!;

    public virtual ICollection<AssignmentAttachment> Attachments { get; set; } = new List<AssignmentAttachment>();

    public virtual ICollection<Submission> Submissions { get; set; } = new List<Submission>();

    public virtual ICollection<ExerciseQuestionFeedback> QuestionFeedbacks { get; set; } = new List<ExerciseQuestionFeedback>();
}
