using Helix.Domain.Enums;

namespace Helix.Domain.Entities;

/// <summary>
/// Full version history and audit trail for question feedback edits/approvals (FR-07).
/// Maps to DB table: exercise_question_feedback_versions
/// </summary>
public class ExerciseQuestionFeedbackVersion
{
    public long Id { get; set; }

    public long FeedbackId { get; set; }

    public short VersionNumber { get; set; }

    /// <summary>
    /// Snapshot of the feedback JSON content at this version.
    /// </summary>
    public string ContentJson { get; set; } = string.Empty;

    /// <summary>
    /// Status snapshot (pending, approved, rejected, needs_review).
    /// </summary>
    public string StatusSnapshot { get; set; } = string.Empty;

    /// <summary>
    /// Source snapshot ("ai" or "mentor").
    /// </summary>
    public string SourceSnapshot { get; set; } = string.Empty;

    /// <summary>
    /// User who performed the change (or mentor id if system triggered on behalf of mentor).
    /// </summary>
    public long ChangedBy { get; set; }

    /// <summary>
    /// Type of change: ai_generated, mentor_edited, approved, rejected, regenerated, needs_review.
    /// </summary>
    public FeedbackChangeType ChangeType { get; set; }

    /// <summary>
    /// Optional human-readable note describing the change.
    /// </summary>
    public string? ChangeNote { get; set; }

    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;

    // Navigation properties
    public virtual ExerciseQuestionFeedback Feedback { get; set; } = null!;

    public virtual User Changer { get; set; } = null!;
}

