using Helix.Domain.Common;
using Helix.Domain.Enums;

namespace Helix.Domain.Entities;

/// <summary>
/// AI evaluation and provisional feedback for an interactive exercise submission.
/// Maps to DB table: submission_ai_feedbacks
/// </summary>
public class SubmissionAiFeedback : BaseEntity
{
    public long SubmissionId { get; set; }

    /// <summary>
    /// Total provisional score suggested by AI (primarily for essay questions).
    /// </summary>
    public decimal? SuggestedScore { get; set; }

    /// <summary>
    /// Overall feedback / critique text across the entire submission.
    /// </summary>
    public string? OverallFeedback { get; set; }

    /// <summary>
    /// JSON array storing per-question detailed breakdown (rubric scores, grammar, vocabulary, misconceptions).
    /// </summary>
    public string? PerQuestionJson { get; set; }

    /// <summary>
    /// Name/version of the AI model used (e.g. gemini-2.5-flash).
    /// </summary>
    public string? AiModel { get; set; }

    /// <summary>
    /// Status of the async generation job: pending, processing, generated, failed.
    /// </summary>
    public AiFeedbackGenerationStatus GenerationStatus { get; set; } = AiFeedbackGenerationStatus.Pending;

    /// <summary>
    /// UTC timestamp when an instance claimed this generation job.
    /// Used for atomic distributed leases across multiple replicas.
    /// </summary>
    public DateTimeOffset? ClaimedAt { get; set; }

    /// <summary>
    /// Identifier of the worker instance that currently holds the claim.
    /// </summary>
    public string? ClaimedBy { get; set; }

    /// <summary>
    /// Error message or failure diagnostic if generation failed.
    /// </summary>
    public string? FailureReason { get; set; }

    /// <summary>
    /// Number of worker claims made for this evaluation. Claims are bounded to prevent
    /// poison messages from being retried forever after repeated worker crashes.
    /// </summary>
    public int AttemptCount { get; set; }

    /// <summary>
    /// Earliest UTC time when a transiently failed evaluation can be claimed again.
    /// </summary>
    public DateTimeOffset? NextAttemptAt { get; set; }

    /// <summary>
    /// UTC timestamp when AI generation was successfully completed.
    /// </summary>
    public DateTimeOffset? GeneratedAt { get; set; }

    /// <summary>
    /// Language ("vi" or "en") the AI feedback was written in. Null for rows created before
    /// the language option existed (those were always Vietnamese).
    /// </summary>
    public string? Language { get; set; }

    /// <summary>
    /// Mentor review gate. Only <see cref="AiFeedbackReviewStatus.Approved"/> content is shown to the student.
    /// </summary>
    public AiFeedbackReviewStatus ReviewStatus { get; set; } = AiFeedbackReviewStatus.Pending;

    /// <summary>
    /// Mentor who approved (and possibly edited) the student-facing feedback.
    /// </summary>
    public long? ReviewedBy { get; set; }

    public DateTimeOffset? ReviewedAt { get; set; }

    /// <summary>
    /// Student-facing overall feedback approved by the mentor. The raw AI text stays in
    /// <see cref="OverallFeedback"/> for audit and is never shown to students.
    /// </summary>
    public string? ReleasedOverallFeedback { get; set; }

    /// <summary>
    /// Student-facing per-question feedback approved by the mentor (JSON array of
    /// essay results without AI points).
    /// </summary>
    public string? ReleasedPerQuestionJson { get; set; }

    // Navigation properties
    public virtual Submission Submission { get; set; } = null!;

    public virtual User? Reviewer { get; set; }
}

